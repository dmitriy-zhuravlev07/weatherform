import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, DoubleSide, type Group, PlaneGeometry, ShaderMaterial } from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { glslNoise } from '../../shaders/noise'
import { smoothstep } from '../../utils/math'
import { approach, precipOverIsland, seasonWeights } from './conditions'

const CURTAINS = [
  { radius: 170, span: 1.9, center: 0.15, base: 26, height: 46, seed: 1.3 },
  { radius: 200, span: 1.5, center: -0.35, base: 34, height: 56, seed: 4.1 },
  { radius: 150, span: 1.1, center: 0.7, base: 22, height: 34, seed: 7.7 },
]

const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  uniform float uSpan;
  uniform float uCenter;
  uniform float uBase;
  uniform float uHeight;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Bend the strip into an arc across the northern sky (−Z), with slow folds.
    float a = uCenter + (uv.x - 0.5) * uSpan;
    float fold = sin(uv.x * 9.0 + uTime * 0.12 + uSeed) * 0.04 + sin(uv.x * 23.0 - uTime * 0.2 + uSeed * 2.0) * 0.015;
    float r = uRadius * (1.0 + fold);
    // Wavy hem: the curtain's lower edge rises and dips along the arc.
    float hem = sin(uv.x * 5.0 + uTime * 0.05 + uSeed) * 7.0 + sin(uv.x * 13.0 - uTime * 0.08 + uSeed * 3.0) * 2.5;
    float h = uHeight * (0.75 + 0.35 * sin(uv.x * 3.0 + uSeed * 1.7));
    vec3 p = vec3(sin(a) * r, uBase + hem + uv.y * h, -cos(a) * r);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`

const fragment = /* glsl */ `
  uniform float uTime;
  uniform float uAmount;
  uniform float uSeed;
  varying vec2 vUv;
  ${glslNoise}
  void main() {
    // Clamp: interpolated UVs can overshoot 1.0 by an ulp, and pow() of a negative base is NaN —
    // which bloom then smears across the whole screen.
    float x = clamp(vUv.x, 0.0, 1.0);
    float y = clamp(vUv.y, 0.0, 1.0);
    // Vertical rays drifting sideways; brightness pulses slowly along the curtain.
    float rays = fbm2(vec2(x * 38.0 + uTime * 0.05 + uSeed, y * 0.6 - uTime * 0.03));
    rays = smoothstep(0.35, 0.9, rays);
    float pulse = 0.55 + 0.45 * fbm2(vec2(x * 3.0 - uTime * 0.04, uSeed));
    // Sharp lower hem, long soft fade upward; fade at both ends of the arc.
    float shape = smoothstep(0.0, 0.06, y) * pow(1.0 - y, 2.2);
    float ends = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
    vec3 green = vec3(0.2, 1.0, 0.55);
    vec3 violet = vec3(0.65, 0.25, 0.95);
    vec3 col = mix(green, violet, smoothstep(0.35, 0.95, y));
    float a = shape * ends * (0.12 + rays * 0.9) * pulse * uAmount * 0.7;
    gl_FragColor = vec4(col * a, a);
  }
`

/** Northern lights on clear, frosty nights — mostly late autumn and winter. */
export function Aurora() {
  const group = useRef<Group>(null)
  const { geometry, materials } = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1, 96, 1).translate(0.5, 0.5, 0)
    const materials = CURTAINS.map(
      (c) =>
        new ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: fragment,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          side: DoubleSide,
          fog: false,
          uniforms: {
            uTime: env.uTime,
            uAmount: { value: 0 },
            uRadius: { value: c.radius },
            uSpan: { value: c.span },
            uCenter: { value: c.center },
            uBase: { value: c.base },
            uHeight: { value: c.height },
            uSeed: { value: c.seed },
          },
        }),
    )
    return { geometry, materials }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      materials.forEach((m) => m.dispose())
    },
    [geometry, materials],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const sw = seasonWeights()
    const want =
      smoothstep(0.7, 0.95, env.uNight.value) *
      (1 - smoothstep(0.2, 0.5, weather.overcast)) *
      (1 - smoothstep(-1, 4, weather.temperature)) *
      (sw.winter + sw.autumn * 0.6 + 0.1) *
      (1 - precipOverIsland() * 2)
    let any = false
    materials.forEach((m, i) => {
      const u = m.uniforms.uAmount
      u.value = approach(u.value, Math.max(0, want) * (i === 2 ? 0.6 : 1), 0.15, dt)
      if (u.value > 0.002) any = true
    })
    if (group.current) group.current.visible = any
  })

  return (
    <group ref={group} renderOrder={-1} visible={false}>
      {materials.map((m, i) => (
        <mesh key={i} geometry={geometry} material={m} frustumCulled={false} />
      ))}
    </group>
  )
}
