import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, ShaderMaterial } from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { mulberry32, smoothstep } from '../../utils/math'
import type { Terrain } from '../terrain/terrain'
import { approach, precipOverIsland, seasonWeights } from './conditions'

const COUNT = 80

const vertex = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uAmount;
  varying float vGlow;
  void main() {
    float t = uTime;
    // Lazy wander around the home spot.
    vec3 p = position + vec3(
      sin(t * 0.31 + aSeed.x * 6.3) * 0.35 + sin(t * 0.77 + aSeed.y * 9.0) * 0.12,
      sin(t * 0.43 + aSeed.z * 5.1) * 0.18,
      cos(t * 0.27 + aSeed.y * 7.7) * 0.35 + cos(t * 0.69 + aSeed.x * 4.0) * 0.12);
    // Each one blinks on its own rhythm; only a share of them are out (uAmount).
    float blink = pow(max(0.0, sin(t * (0.9 + aSeed.w * 1.4) + aSeed.x * 40.0)), 3.0);
    float on = step(aSeed.w, uAmount);
    vGlow = blink * on;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (on > 0.0 ? 210.0 : 0.0) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const fragment = /* glsl */ `
  varying float vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    float a = core * core * vGlow;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.85, 1.0, 0.35) * 3.2 * a, a);
  }
`

/** Fireflies over the meadows and the lake shore on warm, dry, calm summer nights. */
export function Fireflies({ terrain }: { terrain: Terrain }) {
  const { geometry, material } = useMemo(() => {
    const rand = mulberry32(99)
    const pos: number[] = []
    const seed: number[] = []
    let guard = 0
    while (pos.length < COUNT * 3 && guard++ < 5000) {
      const x = (rand() - 0.5) * 16
      const z = (rand() - 0.5) * 13
      const s = terrain.sample(x, z)
      // Meadows, lake shore and village edges; not on the mountain or in the water.
      if (s.edgeT > 0.86 || s.mountain > 0.3 || s.lakeT < 1.05 || s.h < terrain.waterLevel + 0.05) continue
      pos.push(x, s.h + 0.25 + rand() * 0.7, z)
      seed.push(rand(), rand(), rand(), rand())
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geometry.setAttribute('aSeed', new Float32BufferAttribute(seed, 4))
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: env.uTime, uAmount: { value: 0 } },
    })
    return { geometry, material }
  }, [terrain])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const sw = seasonWeights()
    const warm = smoothstep(11, 17, weather.temperature)
    const want =
      smoothstep(0.55, 0.9, env.uNight.value) * (sw.summer + sw.spring * 0.25) * warm * (1 - precipOverIsland() * 2) * (1 - smoothstep(0.35, 0.7, env.uWindStrength.value))
    const u = material.uniforms.uAmount
    u.value = approach(u.value, Math.max(0, want), 0.4, dt)
  })

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />
}
