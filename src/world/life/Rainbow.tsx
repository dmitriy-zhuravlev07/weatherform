import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, DoubleSide, type Group, RingGeometry, ShaderMaterial, Vector3 } from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { smoothstep } from '../../utils/math'
import { approach, precipOverIsland } from './conditions'

const D = 150 // distance of the bow "screen" from the camera
const DEG = Math.PI / 180

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

// Ring UVs from three: uv.y doesn't map radius, so radius is passed via local position length instead.
const fragment = /* glsl */ `
  uniform float uAmount;
  uniform float uInner;
  uniform float uOuter;
  uniform float uReverse;
  varying vec2 vUv;
  varying vec3 vWorld;
  vec3 spectrum(float t) {
    // violet → blue → green → yellow → orange → red
    vec3 c = vec3(0.0);
    c += vec3(0.55, 0.25, 0.9) * smoothstep(0.25, 0.0, abs(t - 0.05));
    c += vec3(0.2, 0.45, 1.0) * smoothstep(0.22, 0.0, abs(t - 0.25));
    c += vec3(0.25, 0.95, 0.35) * smoothstep(0.22, 0.0, abs(t - 0.45));
    c += vec3(1.0, 0.95, 0.25) * smoothstep(0.2, 0.0, abs(t - 0.62));
    c += vec3(1.0, 0.55, 0.15) * smoothstep(0.2, 0.0, abs(t - 0.78));
    c += vec3(1.0, 0.18, 0.12) * smoothstep(0.22, 0.0, abs(t - 0.95));
    return c;
  }
  varying float vR;
  void main() {
    float t = clamp((vR - uInner) / (uOuter - uInner), 0.0, 1.0);
    if (uReverse > 0.5) t = 1.0 - t;
    float edge = smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.82, t);
    // Fade toward the ground line and fully below the horizon.
    float h = smoothstep(-6.0, 22.0, vWorld.y);
    float a = edge * h * uAmount;
    gl_FragColor = vec4(spectrum(t) * a, a);
  }
`

function bowMaterial(inner: number, outer: number, reverse: boolean) {
  return new ShaderMaterial({
    vertexShader: vertex.replace('varying vec3 vWorld;', 'varying vec3 vWorld;\n  varying float vR;').replace('vUv = uv;', 'vUv = uv;\n    vR = length(position.xy);'),
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: false,
    uniforms: { uAmount: { value: 0 }, uInner: { value: inner }, uOuter: { value: outer }, uReverse: { value: reverse ? 1 : 0 } },
  })
}

/**
 * Rainbow: shows when the sun comes out while it has recently been raining. Drawn as a pair of
 * rings around the antisolar point (42° primary, faint reversed 51° secondary), as seen from the camera.
 */
export function Rainbow() {
  const camera = useThree((s) => s.camera)
  const group = useRef<Group>(null)
  const res = useMemo(() => {
    const r1 = D * Math.tan(42 * DEG)
    const w1 = D * Math.tan(2 * DEG)
    const r2 = D * Math.tan(51 * DEG)
    const w2 = D * Math.tan(3.2 * DEG)
    const geo1 = new RingGeometry(r1 - w1, r1 + w1, 160, 1)
    const geo2 = new RingGeometry(r2 - w2, r2 + w2, 160, 1)
    return { geo1, geo2, mat1: bowMaterial(r1 - w1, r1 + w1, false), mat2: bowMaterial(r2 - w2, r2 + w2, true) }
  }, [])
  useEffect(
    () => () => {
      res.geo1.dispose()
      res.geo2.dispose()
      res.mat1.dispose()
      res.mat2.dispose()
    },
    [res],
  )

  const memory = useRef(0)
  const amount = useRef(0)
  const anti = useMemo(() => new Vector3(), [])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const g = group.current
    if (!g) return
    const rain = precipOverIsland()
    // "It rained a moment ago": rises with rain, fades over ~a minute.
    memory.current = Math.max(memory.current * Math.exp(-dt / 50), Math.min(1, rain * 2.5))
    const sunEl = env.uSunDir.value.y
    const sun = smoothstep(0.03, 0.12, sunEl) * (1 - smoothstep(0.55, 0.75, sunEl)) // the bow sits too low when the sun is high
    const sunny = 1 - smoothstep(0.35, 0.7, weather.overcast)
    const want = memory.current * sun * sunny * (1 - smoothstep(0.25, 0.6, rain)) * (1 - env.uSnow.value)
    amount.current = approach(amount.current, want, 0.35, dt)
    const a = amount.current
    g.visible = a > 0.005
    if (!g.visible) return
    res.mat1.uniforms.uAmount.value = a * 0.55
    res.mat2.uniforms.uAmount.value = a * 0.18
    anti.copy(env.uSunDir.value).multiplyScalar(-D)
    g.position.copy(camera.position).add(anti)
    g.lookAt(camera.position)
  })

  return (
    <group ref={group} visible={false} renderOrder={-1}>
      <mesh geometry={res.geo1} material={res.mat1} frustumCulled={false} />
      <mesh geometry={res.geo2} material={res.mat2} frustumCulled={false} />
    </group>
  )
}
