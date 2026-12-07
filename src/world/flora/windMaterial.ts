import { DoubleSide, MeshStandardMaterial } from 'three'
import { env } from '../../sim/env'

export interface WindOptions {
  /** Local height at which bending reaches its full amount. */
  height: number
  /** Max horizontal displacement at full height in a storm. */
  amount: number
  /** Extra fast flutter for leaves/blades. */
  flutter?: number
  doubleSide?: boolean
  /** Faceted shading (default). Grass uses smooth up-facing normals instead, to blend with the ground. */
  flat?: boolean
}

/**
 * Flat-shaded vertex-colored material whose instances bend with the shared wind uniforms.
 * Bending is computed in world space so rotated instances lean the same way.
 */
export function createWindMaterial({ height, amount, flutter = 0, doubleSide = false, flat = true }: WindOptions) {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: flat,
    roughness: 0.9,
    metalness: 0,
  })
  if (doubleSide) mat.side = DoubleSide
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = env.uTime
    shader.uniforms.uWindDir = env.uWindDir
    shader.uniforms.uWindStrength = env.uWindStrength
    shader.uniforms.uFlowField = env.uFlowField
    shader.uniforms.uAccumBounds = env.uAccumBounds
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uTime;
        uniform vec3 uWindDir;
        uniform float uWindStrength;
        uniform sampler2D uFlowField;
        uniform vec4 uAccumBounds;`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          vec3 root = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 root = vec3(0.0);
        #endif
        vec4 world = modelMatrix * mvPosition;
        float h = clamp((world.y - (modelMatrix * vec4(root, 1.0)).y) / ${height.toFixed(3)}, 0.0, 1.5);
        float bend = h * h;
        float phase = root.x * 0.73 + root.z * 0.91;
        // Gust fronts rolling across the island along the wind direction.
        float front = dot(root.xz, uWindDir.xz);
        float wave = sin(front * 0.9 - uTime * (1.2 + uWindStrength * 2.5) + sin(dot(root.xz, vec2(-uWindDir.z, uWindDir.x)) * 0.6) * 0.8);
        float gust = 0.55 + 0.45 * wave * (0.6 + 0.4 * sin(uTime * 0.37 + phase));
        float sway = sin(uTime * (1.4 + uWindStrength * 2.2) + phase) * 0.35;
        float push = uWindStrength * (gust + sway) + 0.06 * sin(uTime * 1.1 + phase);
        world.xz += uWindDir.xz * push * bend * ${amount.toFixed(3)};
        // Local gusts from the wind brush.
        vec2 fuv = (root.xz - uAccumBounds.xy) / uAccumBounds.zw;
        vec2 flow = texture2D(uFlowField, clamp(fuv, 0.0, 1.0)).rg;
        float fl = length(flow);
        world.xz += flow * bend * ${amount.toFixed(3)} * (0.9 + 0.3 * sin(uTime * 9.0 + phase));
        world.xyz += vec3(sin(uTime * 13.0 + world.x * 7.0), 0.0, cos(uTime * 11.0 + world.z * 7.0)) * 0.02 * fl * bend;
        ${
          flutter > 0
            ? `world.xyz += vec3(sin(uTime * 7.0 + world.x * 9.0), sin(uTime * 6.0 + world.z * 7.0), cos(uTime * 8.0 + world.y * 8.0))
                 * ${flutter.toFixed(3)} * (0.3 + uWindStrength) * bend;`
            : ''
        }
        mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;`,
      )
  }
  // Distinct program cache key per configuration.
  mat.customProgramCacheKey = () => `wind-${height}-${amount}-${flutter}-${flat}`
  return mat
}
