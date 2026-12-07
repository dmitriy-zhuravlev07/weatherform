import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  Color,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  type InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  Euler,
} from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { mulberry32 } from '../../utils/math'

export interface PuffSpawn {
  pos: Vector3
  vel: Vector3
  size: number
}

export interface PuffsProps {
  count: number
  life: number
  /** Fill `out` with a fresh particle. `slot` lets emitters spread particles over several sources. */
  spawn: (out: PuffSpawn, rand: () => number, slot: number) => void
  color?: string
  opacity?: number
  /** Size multiplier reached at end of life. */
  growth?: number
  /** How strongly the wind pushes the puffs. */
  windFactor?: number
  /** 0..1 multiplier on visibility (e.g. chimney smoke stronger at night). Called each frame. */
  intensity?: () => number
  castShadow?: boolean
  /** Self-lit color (flames) — HDR intensity feeds the bloom. */
  emissive?: string
  emissiveIntensity?: number
  /** Extra upward acceleration (flames) or downward (sparks, negative). */
  lift?: number
}

interface Particle {
  pos: Vector3
  vel: Vector3
  size: number
  age: number
  rot: Quaternion
}

/** Tiny CPU particle system of low-poly puffs (smoke, mist, spray). Cheap for a few dozen instances. */
export function Puffs({
  count,
  life,
  spawn,
  color = '#ffffff',
  opacity = 0.8,
  growth = 2,
  windFactor = 1,
  intensity,
  castShadow = false,
  emissive,
  emissiveIntensity = 0,
  lift = 0,
}: PuffsProps) {
  const mesh = useRef<InstancedMesh>(null)
  const rand = useMemo(() => mulberry32(count * 977 + Math.round(life * 100)), [count, life])

  const { geometry, material, alpha } = useMemo(() => {
    const geometry = new IcosahedronGeometry(1, 0)
    const alpha = new InstancedBufferAttribute(new Float32Array(count), 1)
    alpha.setUsage(DynamicDrawUsage)
    geometry.setAttribute('aAlpha', alpha)
    const material = new MeshStandardMaterial({
      color: new Color(color),
      flatShading: true,
      roughness: 1,
      transparent: true,
      depthWrite: false,
      opacity,
    })
    if (emissive) {
      material.emissive = new Color(emissive)
      material.emissiveIntensity = emissiveIntensity
    }
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;')
    }
    return { geometry, material, alpha }
  }, [count, color, opacity, emissive, emissiveIntensity])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const particles = useMemo<Particle[]>(() => {
    const e = new Euler()
    return Array.from({ length: count }, (_, i) => {
      const s: PuffSpawn = { pos: new Vector3(), vel: new Vector3(), size: 1 }
      spawn(s, rand, i)
      e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3)
      // Stagger ages so the stream is continuous from the first frame.
      return { ...s, age: (i / count) * life, rot: new Quaternion().setFromEuler(e) }
    })
    // spawn is expected to be stable for the emitter's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, life, rand])

  const m = useMemo(() => new Matrix4(), [])
  const scale = useMemo(() => new Vector3(), [])
  const tmp = useMemo<PuffSpawn>(() => ({ pos: new Vector3(), vel: new Vector3(), size: 1 }), [])

  const flow = useMemo<[number, number]>(() => [0, 0], [])

  useFrame((_, rawDt) => {
    const im = mesh.current
    if (!im) return
    const dt = Math.min(rawDt, 0.1)
    const wind = env.uWindDir.value
    const ws = env.uWindStrength.value * windFactor
    const k = intensity ? intensity() : 1
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]
      p.age += dt
      if (p.age >= life) {
        spawn(tmp, rand, i)
        p.pos.copy(tmp.pos)
        p.vel.copy(tmp.vel)
        p.size = tmp.size
        p.age = 0
      }
      p.vel.y += lift * dt
      p.pos.addScaledVector(p.vel, dt)
      p.pos.x += wind.x * ws * dt * 1.6
      p.pos.z += wind.z * ws * dt * 1.6
      if (weather.trails.length) {
        weather.flowAt(p.pos.x, p.pos.z, flow)
        p.pos.x += flow[0] * windFactor * dt * 2
        p.pos.z += flow[1] * windFactor * dt * 2
      }
      const t = p.age / life
      const s = p.size * (1 + (growth - 1) * t)
      scale.set(s, s * 0.8, s)
      m.compose(p.pos, p.rot, scale)
      im.setMatrixAt(i, m)
      alpha.setX(i, Math.min(t / 0.15, 1) * (1 - t) * (1 - t) * k)
    }
    im.instanceMatrix.needsUpdate = true
    alpha.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, count]}
      frustumCulled={false}
      castShadow={castShadow}
    />
  )
}
