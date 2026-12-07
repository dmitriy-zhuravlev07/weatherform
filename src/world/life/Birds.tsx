import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, Euler, Float32BufferAttribute, InstancedBufferAttribute, type InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { env } from '../../sim/env'
import { mulberry32 } from '../../utils/math'
import { approach, precipOverIsland, seasonWeights, stormNearby } from './conditions'

const UP = new Vector3(0, 1, 0)
const FLOCKS = 2
const PER_FLOCK = 9
const COUNT = FLOCKS * PER_FLOCK

/** A tiny low-poly bird: body sliver + two wings; aWing marks how far a vertex is out on a wing. */
function birdGeometry() {
  const v: number[] = []
  const w: number[] = []
  const tri = (a: number[], b: number[], c: number[], wa: number, wb: number, wc: number) => {
    v.push(...a, ...b, ...c)
    w.push(wa, wb, wc)
  }
  // Body (nose +Z).
  tri([0, 0.012, 0.13], [-0.022, 0, -0.02], [0.022, 0, -0.02], 0, 0, 0)
  tri([-0.022, 0, -0.02], [0, 0.004, -0.12], [0.022, 0, -0.02], 0, 0, 0)
  // Wings: inner panel and outer tip (tips flap more).
  for (const s of [-1, 1]) {
    tri([0, 0.005, 0.05], [s * 0.12, 0, 0.02], [0, 0.005, -0.04], 0, 0.55, 0)
    tri([s * 0.12, 0, 0.02], [s * 0.25, 0, -0.05], [0, 0.005, -0.04], 0.55, 1, 0)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(v, 3))
  g.setAttribute('aWing', new Float32BufferAttribute(w, 1))
  return g
}

const vertex = /* glsl */ `
  attribute float aWing;
  attribute float aPhase;
  attribute float aFlap;
  uniform float uTime;
  varying float vShade;
  void main() {
    vec3 p = position;
    // Flap: tips swing most; aFlap blends flapping with gliding.
    float s = sin(uTime * 13.0 + aPhase);
    p.y += s * 0.13 * aWing * aFlap + (1.0 - aFlap) * 0.03 * aWing;
    p.x *= 1.0 - 0.18 * abs(s) * aWing * aFlap;
    vShade = 0.75 + 0.25 * s * aWing;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`

const fragment = /* glsl */ `
  uniform vec3 uAmbient;
  uniform vec3 uLightColor;
  varying float vShade;
  void main() {
    vec3 base = vec3(0.12, 0.13, 0.16);
    vec3 col = base * (uAmbient * 0.9 + uLightColor * 0.35) * vShade + base * 0.25;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

interface Flock {
  presence: number
  angle: number
  speed: number
  radius: number
  height: number
  seed: number
}

/** Two small flocks circling the valley by day; they leave in storms, rain, gales and at night. */
export function Birds() {
  const mesh = useRef<InstancedMesh>(null)
  const { geometry, material, flap } = useMemo(() => {
    const geometry = birdGeometry()
    const rand = mulberry32(42)
    const phase = new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, () => rand() * 6.28), 1)
    const flap = new InstancedBufferAttribute(new Float32Array(COUNT).fill(1), 1)
    geometry.setAttribute('aPhase', phase)
    geometry.setAttribute('aFlap', flap)
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uTime: env.uTime, uAmbient: env.uAmbient, uLightColor: env.uLightColor },
    })
    return { geometry, material, phase, flap }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const flocks = useRef<Flock[]>(
    Array.from({ length: FLOCKS }, (_, i) => ({ presence: 0, angle: i * 3.1, speed: (i ? -1 : 1) * (0.16 + i * 0.03), radius: 7.5 + i * 2, height: 4.6 + i * 1.3, seed: i * 17 })),
  )
  // Formation offsets (loose V), per bird.
  const offsets = useMemo(() => {
    const r = mulberry32(7)
    return Array.from({ length: COUNT }, (_, i) => {
      const k = i % PER_FLOCK
      const side = k % 2 ? 1 : -1
      const row = Math.ceil(k / 2)
      return new Vector3(side * row * 0.32 + (r() - 0.5) * 0.15, (r() - 0.5) * 0.3, -row * 0.36 + (r() - 0.5) * 0.15)
    })
  }, [])
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), e: new Euler(0, 0, 0, 'YXZ'), p: new Vector3(), s: new Vector3(), o: new Vector3() }), [])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const im = mesh.current
    if (!im) return
    const t = env.uTime.value
    const sw = seasonWeights()
    const calm = (1 - env.uNight.value) * (1 - precipOverIsland() * 1.6) * (stormNearby() ? 0 : 1) * (1 - Math.max(0, env.uWindStrength.value - 0.6) * 2.5)
    const activity = Math.max(0, calm) * (1 - sw.winter * 0.5)

    let n = 0
    flocks.current.forEach((f, fi) => {
      // The second flock only shows up when conditions are really nice.
      const want = activity > (fi === 0 ? 0.25 : 0.6) ? 1 : 0
      f.presence = approach(f.presence, want, want ? 0.25 : 0.5, dt)
      f.angle += f.speed * dt * (1 + env.uWindStrength.value * 0.6)
      if (f.presence < 0.01) return
      // Leaving = spiral far out and up; arriving = the reverse.
      const away = (1 - f.presence) * 26
      const R = f.radius + Math.sin(t * 0.07 + f.seed) * 2 + away
      const cx = Math.cos(f.angle) * R
      const cz = Math.sin(f.angle) * R * 0.8
      const cy = f.height + Math.sin(t * 0.21 + f.seed) * 0.6 + away * 0.25
      // Heading = path tangent.
      const sg = Math.sign(f.speed)
      const heading = Math.atan2(-Math.sin(f.angle) * R * sg, Math.cos(f.angle) * R * 0.8 * sg)
      const bank = -Math.sign(f.speed) * 0.35
      for (let i = 0; i < PER_FLOCK; i++) {
        const idx = fi * PER_FLOCK + i
        const o = tmp.o.copy(offsets[idx])
        o.x += Math.sin(t * 0.9 + idx) * 0.08
        o.y += Math.sin(t * 1.3 + idx * 2.1) * 0.06
        o.applyAxisAngle(UP, heading)
        tmp.p.set(cx + o.x, cy + o.y, cz + o.z)
        tmp.e.set(Math.sin(t * 0.8 + idx) * 0.08, heading, bank + Math.sin(t * 1.1 + idx) * 0.1)
        tmp.q.setFromEuler(tmp.e)
        tmp.s.setScalar(1.25)
        tmp.m.compose(tmp.p, tmp.q, tmp.s)
        im.setMatrixAt(n, tmp.m)
        // Glide now and then.
        flap.setX(n, Math.sin(t * 0.45 + idx * 1.7) > 0.35 ? 0.15 : 1)
        n++
      }
    })
    im.count = n
    im.instanceMatrix.needsUpdate = true
    flap.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, COUNT]} frustumCulled={false} />
}
