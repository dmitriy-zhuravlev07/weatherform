import { Color, DoubleSide, ShaderMaterial } from 'three'
import { MAX_CLOUDS, env } from '../../sim/env'
import { glslNoise } from '../../shaders/noise'

/**
 * Stylized faceted water: flat-shaded wave facets, depth tint, shore foam,
 * flow streaks along `aFlow`, sky fresnel and sun/moon glints.
 */
const vertex = /* glsl */ `
  attribute float aDepth;
  attribute vec2 aFlow;
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uIce;
  varying vec3 vWorld;
  varying float vDepth;
  varying vec2 vFlow;

  void main() {
    vec3 p = position;
    vec4 w0 = modelMatrix * vec4(p, 1.0);
    float wave = sin(w0.x * 2.1 + uTime * 1.3) * cos(w0.z * 1.7 - uTime * 1.1)
               + 0.5 * sin((w0.x + w0.z) * 3.3 + uTime * 2.0);
    float amp = 0.028 * smoothstep(0.03, 0.3, aDepth) * (0.5 + 1.8 * uWindStrength) * (1.0 - uIce);
    p.y += wave * amp;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vDepth = aDepth;
    vFlow = aFlow;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform vec3 uAmbient;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyTop;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform float uOpacity;
  uniform vec4 uClouds[${MAX_CLOUDS}];
  uniform float uSnow;
  uniform float uIce;
  uniform float uWindStrength;
  uniform vec3 uWindDir;
  uniform sampler2D uAccum;
  uniform vec4 uAccumBounds;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  varying float vDepth;
  varying vec2 vFlow;

  ${glslNoise}

  void main() {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (n.y < 0.0) n = -n;
    vec3 V = normalize(cameraPosition - vWorld);

    float speed = length(vFlow);
    vec2 fdir = speed > 1e-4 ? vFlow / speed : vec2(1.0, 0.0);
    vec2 along = vec2(dot(vWorld.xz, fdir), dot(vWorld.xz, vec2(-fdir.y, fdir.x)));
    float ripple = fbm2(vWorld.xz * 1.4 - vFlow * uTime * 1.5 + uTime * 0.04);

    float depthT = smoothstep(0.0, 0.75, vDepth);
    vec3 base = mix(uShallow, uDeep, depthT);

    float ndl = max(dot(n, uLightDir), 0.0);
    vec3 col = base * (uAmbient * 0.95 + uLightColor * (0.25 + 0.25 * ndl));

    float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
    col = mix(col, mix(uSkyHorizon, uSkyTop, 0.35) * 0.85, fres * 0.55);

    vec3 H = normalize(uLightDir + V);
    float spec = pow(max(dot(n, H), 0.0), 90.0);
    col += uLightColor * spec * 0.9;

    // Flow streaks (strong in channels, faint on the lake).
    float streak = smoothstep(0.6, 0.78, fbm2(vec2(along.x * 1.6 - uTime * speed * 4.0, along.y * 7.0)));
    // Shore foam, wobbling with the ripples.
    float foam = 1.0 - smoothstep(0.0, 0.035 + ripple * 0.035, vDepth);
    float white = clamp(foam * 0.85 + streak * smoothstep(0.25, 0.9, speed) * 0.5, 0.0, 1.0);
    vec3 foamCol = vec3(1.0) * (uAmbient + uLightColor * 0.45);
    col = mix(col, foamCol, white);

    // Whitecaps in strong wind.
    float caps = smoothstep(0.66, 0.78, fbm2(vWorld.xz * 1.3 - uWindDir.xz * uTime * 1.2)) * smoothstep(0.5, 0.9, uWindStrength) * depthT;
    col = mix(col, foamCol, caps * 0.8);

    // Rain rings under raining clouds.
    float rain = 0.0;
    for (int i = 0; i < ${MAX_CLOUDS}; i++) {
      vec4 c = uClouds[i];
      float d = length(vWorld.xz - c.xy);
      rain = max(rain, c.w * (1.0 - smoothstep(c.z * 0.55, c.z * 0.95, d)));
    }
    rain *= (1.0 - uSnow) * (1.0 - uIce);
    if (rain > 0.01) {
      vec2 cell = floor(vWorld.xz * 3.0);
      vec2 f = fract(vWorld.xz * 3.0) - 0.5;
      float h = hash12(cell);
      float life = fract(uTime * 1.6 + h * 7.0);
      vec2 o = (vec2(hash12(cell + 3.1), hash12(cell + 7.7)) - 0.5) * 0.5;
      float ring = smoothstep(0.035, 0.0, abs(length(f - o) - life * 0.32)) * (1.0 - life);
      col += (uAmbient + uLightColor * 0.3) * ring * rain * step(h, 0.4 + rain * 0.5) * 0.7;
      col *= 1.0 - rain * 0.12;
    }

    float alpha = clamp(mix(0.62, 0.94, depthT) + white * 0.3, 0.0, 1.0) * uOpacity;

    // Ice: pale, matte, cracked; snow settles on it.
    if (uIce > 0.001) {
      float crack = smoothstep(0.025, 0.0, abs(fbm2(vWorld.xz * 1.7) - 0.5)) + smoothstep(0.02, 0.0, abs(fbm2(vWorld.xz * 4.1 + 7.0) - 0.5)) * 0.5;
      vec3 iceCol = vec3(0.78, 0.88, 0.94) * (uAmbient * 1.05 + uLightColor * 0.45) * (1.0 - crack * 0.25);
      iceCol += uLightColor * spec * 0.4;
      vec2 aUv = (vWorld.xz - uAccumBounds.xy) / uAccumBounds.zw;
      float snowOnIce = smoothstep(0.05, 0.4, texture2D(uAccum, clamp(aUv, 0.0, 1.0)).g);
      iceCol = mix(iceCol, vec3(0.93, 0.96, 1.0) * (uAmbient + uLightColor * 0.5), snowOnIce);
      // Freezes from the shore inward.
      float edgeFirst = smoothstep(0.0, 1.0, uIce * 1.6 - depthT * 0.6);
      col = mix(col, iceCol, edgeFirst);
      alpha = mix(alpha, 0.97, edgeFirst);
    }
    col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld)));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createWaterMaterial() {
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    side: DoubleSide,
    uniforms: {
      uTime: env.uTime,
      uWindStrength: env.uWindStrength,
      uLightDir: env.uLightDir,
      uLightColor: env.uLightColor,
      uAmbient: env.uAmbient,
      uSkyHorizon: env.uSkyHorizon,
      uSkyTop: env.uSkyTop,
      uShallow: { value: new Color('#62c4bd') },
      uDeep: { value: new Color('#1f6a88') },
      uOpacity: { value: 1 },
      uClouds: env.uClouds,
      uSnow: env.uSnow,
      uIce: env.uIce,
      uWindDir: env.uWindDir,
      uAccum: env.uAccum,
      uAccumBounds: env.uAccumBounds,
      uFogColor: env.uFogColor,
      uFogNear: env.uFogNear,
      uFogFar: env.uFogFar,
    },
  })
}

/** Falling water sheet: fast vertical streaks, fades out as it dissolves into the void. */
const fallVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fallFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLightColor;
  uniform vec3 uAmbient;
  uniform vec3 uShallow;
  uniform float uIce;
  varying vec2 vUv;
  varying vec3 vWorld;

  ${glslNoise}

  void main() {
    float flow = uTime * (1.0 - uIce * 0.92);
    float streak = fbm2(vec2(vUv.x * 9.0, vUv.y * 2.5 - flow * 2.4));
    float fine = vnoise(vec2(vUv.x * 30.0, vUv.y * 6.0 - flow * 4.0));
    float white = smoothstep(0.45, 0.75, streak * 0.8 + fine * 0.35);
    // More foam at the lip and as the sheet breaks up below.
    white = max(white, smoothstep(0.08, 0.0, vUv.y) * 0.8);
    white = max(white, smoothstep(0.45, 1.0, vUv.y) * 0.7);

    vec3 lit = uAmbient + uLightColor * 0.4;
    vec3 col = mix(uShallow * lit, vec3(1.0) * lit, white);

    float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
    float fade = 1.0 - smoothstep(0.55, 1.0, vUv.y);
    float breakup = smoothstep(0.25, 0.6, streak + (1.0 - vUv.y) * 0.5);
    float alpha = (0.55 + 0.4 * white) * edge * fade * breakup;
    // Frozen falls: icicle-white and shorter.
    col = mix(col, vec3(0.86, 0.93, 0.98) * lit, uIce * 0.7);
    alpha *= 1.0 - uIce * smoothstep(0.25, 0.6, vUv.y);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createWaterfallMaterial() {
  return new ShaderMaterial({
    vertexShader: fallVertex,
    fragmentShader: fallFragment,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uTime: env.uTime,
      uLightColor: env.uLightColor,
      uAmbient: env.uAmbient,
      uShallow: { value: new Color('#7fd6d4') },
      uIce: env.uIce,
    },
  })
}
