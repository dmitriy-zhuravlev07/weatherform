import { DataTexture, FloatType, LinearFilter, RedFormat } from 'three'
import { env } from '../../sim/env'
import type { Terrain } from '../terrain/terrain'

const SIZE = 160
export const VOID_Y = -30

/**
 * Bakes a top-down height texture over the accumulation bounds so GPU effects
 * (rain stopping at the ground, splashes, fog hugging terrain) know where the surface is.
 * Water counts as surface; outside the island it's the void far below.
 */
export function bakeHeightMap(t: Terrain) {
  const b = env.uAccumBounds.value
  const data = new Float32Array(SIZE * SIZE)
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const x = b.x + ((i + 0.5) / SIZE) * b.z
      const z = b.y + ((j + 0.5) / SIZE) * b.w
      const s = t.sample(x, z)
      data[j * SIZE + i] = s.edgeT < 1 ? Math.max(s.h, t.waterLevel) : VOID_Y
    }
  }
  const tex = new DataTexture(data, SIZE, SIZE, RedFormat, FloatType)
  tex.minFilter = LinearFilter
  tex.magFilter = LinearFilter
  tex.needsUpdate = true
  env.uHeightMap.value = tex
  return tex
}

/** GLSL helper: ground height at a world xz (requires uHeightMap + uAccumBounds uniforms). */
export const glslGround = /* glsl */ `
  float groundAt(vec2 xz) {
    vec2 uv = (xz - uAccumBounds.xy) / uAccumBounds.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return ${VOID_Y.toFixed(1)};
    return texture2D(uHeightMap, uv).r;
  }
`
