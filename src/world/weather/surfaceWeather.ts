import type { Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three'
import { env } from '../../sim/env'

export type Seasonal = 'none' | 'meadow' | 'deciduous' | 'shrub' | 'evergreen'

export interface SurfaceOptions {
  /** Treat surfaces as at least this up-facing for snow (grass/foliage catch snow even on slanted faces). */
  upBias?: number
  /** Grass/foliage dry out and yellow in a heatwave. */
  dryable?: boolean
  /** How strongly rain darkens the surface (0..1). */
  wetness?: number
  /** Vertex attribute (0..1) masking the living part (grass faces, foliage) for heat + season effects. */
  dryAttr?: string
  /** How the masked part changes through the year. */
  seasonal?: Seasonal
  /** Shrink the geometry to nothing out of season (meadow flowers). */
  shrinkOutOfSeason?: boolean
  /** Sky-coloured rim light on grazing edges, so silhouettes separate from the background. */
  rim?: number
}

const SEASON_GLSL: Record<Seasonal, string> = {
  none: '',
  meadow: /* glsl */ `
    {
      float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      vec3 spring = diffuseColor.rgb * vec3(0.98, 1.08, 0.86);
      vec3 autumn = vec3(l * 1.3, l * 1.08, l * 0.5);
      vec3 winter = vec3(l * 1.0, l * 0.98, l * 0.78) * 0.9;
      vec3 c = diffuseColor.rgb * uSeasonW.y + spring * uSeasonW.x + autumn * uSeasonW.z + winter * uSeasonW.w;
      diffuseColor.rgb = mix(diffuseColor.rgb, c, vDryMask);
    }`,
  deciduous: /* glsl */ `
    if (vDryMask > 0.5) {
      float h = fract(sin(dot(floor(vWxPos * 5.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      if (h < uLeafLoss) discard;
      float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      float hk = fract(h * 7.31);
      vec3 fall = hk < 0.4 ? vec3(1.0, 0.72, 0.18) : hk < 0.75 ? vec3(0.98, 0.45, 0.14) : vec3(0.78, 0.22, 0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, fall * (l * 1.6 + 0.12), uAutumn * 0.9);
      // Fresh spring green + blossom flecks.
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 1.1, 0.85), uSeasonW.x);
      if (fract(h * 3.7) > 1.0 - uBlossom * 0.3) diffuseColor.rgb = hk < 0.5 ? vec3(1.0, 0.78, 0.86) : vec3(0.98, 0.96, 0.95);
    }`,
  shrub: /* glsl */ `
    if (vDryMask > 0.5) {
      float h = fract(sin(dot(floor(vWxPos * 6.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      if (h < uLeafLoss * 0.6) discard;
      float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      vec3 fall = fract(h * 7.0) < 0.5 ? vec3(0.9, 0.5, 0.16) : vec3(0.75, 0.3, 0.15);
      diffuseColor.rgb = mix(diffuseColor.rgb, fall * (l * 1.6 + 0.1), uAutumn * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.85, 0.82, 0.7), uSeasonW.w * 0.6);
    }`,
  evergreen: /* glsl */ `
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.88, 0.86), uSeasonW.w * vDryMask);`,
}

/**
 * Adds weather + season response to a built-in (Standard) material: reads the accumulation map
 * and darkens/glosses wet surfaces, whitens snowy up-facing faces (incl. the mountain snow line
 * and winter cover), scorches grass in heat, recolors and drops foliage through the year.
 * Chains with any existing onBeforeCompile (e.g. the wind material).
 */
export function withWeather<T extends Material>(
  mat: T,
  { upBias = 0, dryable = false, wetness = 0.4, dryAttr, seasonal = 'none', shrinkOutOfSeason = false, rim = 0.22 }: SurfaceOptions = {},
): T {
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey?.bind(mat)
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    prev?.call(mat, shader, renderer)
    Object.assign(shader.uniforms, {
      uAccum: env.uAccum,
      uAccumBounds: env.uAccumBounds,
      uHeat: env.uHeat,
      uSeasonW: env.uSeasonW,
      uLeafLoss: env.uLeafLoss,
      uAutumn: env.uAutumn,
      uBlossom: env.uBlossom,
      uFlowers: env.uFlowers,
      uSnowline: env.uSnowline,
      uSeasonSnow: env.uSeasonSnow,
      uRimColor: env.uSkyHorizon,
      uRimNight: env.uNight,
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWxPos;\nvarying float vDryMask;\nuniform float uFlowers;\n${dryAttr ? `attribute float ${dryAttr};` : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${shrinkOutOfSeason ? 'transformed *= uFlowers;' : ''}`,
      )
      .replace(
        '#include <fog_vertex>',
        /* glsl */ `#include <fog_vertex>
        vDryMask = ${dryAttr ?? '1.0'};
        {
          vec4 wxp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wxp = instanceMatrix * wxp;
          #endif
          vWxPos = (modelMatrix * wxp).xyz;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uAccum;
        uniform vec4 uAccumBounds;
        uniform float uHeat;
        uniform vec4 uSeasonW;
        uniform float uLeafLoss;
        uniform float uAutumn;
        uniform float uBlossom;
        uniform float uSnowline;
        uniform float uSeasonSnow;
        uniform vec3 uRimColor;
        uniform float uRimNight;
        varying vec3 vWxPos;
        varying float vDryMask;
        float wxWet = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        ${SEASON_GLSL[seasonal]}
        {
          vec2 aUv = (vWxPos.xz - uAccumBounds.xy) / uAccumBounds.zw;
          vec4 acc = texture2D(uAccum, clamp(aUv, 0.0, 1.0));
          vec3 wfn = normalize(cross(dFdx(vWxPos), dFdy(vWxPos)));
          float up = max(wfn.y, ${upBias.toFixed(2)});
          float n = fract(sin(dot(floor(vWxPos * 3.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          // Fallen snow + mountain snow line + winter blanket, all only on up-facing surfaces.
          float cover = max(acc.g, max(smoothstep(uSnowline - 0.2, uSnowline + 0.5, vWxPos.y + n * 0.35), uSeasonSnow * (0.75 + n * 0.25)));
          float snowAmt = smoothstep(0.04, 0.45, cover) * smoothstep(0.35, 0.7, up);
          wxWet = acc.r * (1.0 - snowAmt);
          diffuseColor.rgb *= 1.0 - ${wetness.toFixed(2)} * wxWet;
          ${
            dryable
              ? `float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
                 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum * 1.35, lum * 1.15, lum * 0.55), uHeat * 0.75 * vDryMask);`
              : ''
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), snowAmt);
          // Glints in fresh snow.
          float glint = step(0.993, fract(sin(dot(floor(vWxPos * 38.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453));
          diffuseColor.rgb += glint * snowAmt * 1.8;
          // Lightning scorch.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.1, 0.09), acc.b * 0.85);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        rim > 0
          ? /* glsl */ `{
          float rimT = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          outgoingLight += uRimColor * pow(rimT, 3.0) * ${rim.toFixed(2)} * (1.0 - 0.75 * uRimNight);
        }
        #include <opaque_fragment>`
          : '#include <opaque_fragment>',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.25, wxWet * 0.8);`,
      )
  }
  mat.customProgramCacheKey = () =>
    `${prevKey ? prevKey() : ''}|wx-${upBias}-${dryable}-${wetness}-${dryAttr}-${seasonal}-${shrinkOutOfSeason}-${rim}`
  mat.needsUpdate = true
  return mat
}
