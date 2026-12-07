import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, Float32BufferAttribute, type Group, type Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry } from 'three'
import { env } from '../../sim/env'
import { ISLAND } from '../terrain/config'
import type { Terrain } from '../terrain/terrain'
import { stormNearby } from './conditions'

const JUMP = 0.95 // seconds in the air

/** Flat-shaded fish: a stretched diamond body with a forked tail (nose +Z). */
function fishGeometry() {
  const v = [
    // body top/bottom halves
    0, 0, 0.16, 0, 0.045, 0, 0.03, 0, 0,
    0, 0, 0.16, -0.03, 0, 0, 0, 0.045, 0,
    0, 0, 0.16, 0.03, 0, 0, 0, -0.035, 0,
    0, 0, 0.16, 0, -0.035, 0, -0.03, 0, 0,
    0, 0.045, 0, 0, 0, -0.13, 0.03, 0, 0,
    0, 0.045, 0, -0.03, 0, 0, 0, 0, -0.13,
    0, -0.035, 0, 0.03, 0, 0, 0, 0, -0.13,
    0, -0.035, 0, 0, 0, -0.13, -0.03, 0, 0,
    // tail
    0, 0, -0.12, 0, 0.06, -0.2, 0, 0.005, -0.15,
    0, 0, -0.12, 0, -0.005, -0.15, 0, -0.06, -0.2,
  ]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(v, 3))
  g.computeVertexNormals()
  return g
}

interface Jump {
  t: number
  x: number
  z: number
  dx: number
  dz: number
}

/** Now and then a fish leaps out of the lake (mostly at dawn and dusk), with ripples where it breaks the water. */
export function Fish({ terrain }: { terrain: Terrain }) {
  const fish = useRef<Mesh>(null)
  const rings = useRef<Group>(null)
  const res = useMemo(
    () => ({
      fishGeo: fishGeometry(),
      fishMat: new MeshStandardMaterial({ color: '#c9b48a', metalness: 0.35, roughness: 0.35, flatShading: true }),
      ringGeo: new RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2),
      ringMat: [0, 1].map(() => new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })),
    }),
    [],
  )
  useEffect(
    () => () => {
      res.fishGeo.dispose()
      res.fishMat.dispose()
      res.ringGeo.dispose()
      res.ringMat.forEach((m) => m.dispose())
    },
    [res],
  )

  const state = useRef<{ next: number; jump: Jump | null; ring: { t: number; x: number; z: number }[] }>({ next: 4, jump: null, ring: [] })

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const st = state.current
    const f = fish.current
    if (!f) return
    const W = terrain.waterLevel
    const frozen = env.uIce.value > 0.3

    st.next -= dt
    if (!st.jump && st.next <= 0 && !frozen && !stormNearby()) {
      // Pick a spot well inside the lake.
      for (let k = 0; k < 12; k++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * ISLAND.lake.radius * 0.7
        const x = ISLAND.lake.x + Math.cos(a) * r
        const z = ISLAND.lake.z + Math.sin(a) * r
        if (terrain.sample(x, z).lakeT < 0.75) {
          const d = Math.random() * Math.PI * 2
          st.jump = { t: 0, x, z, dx: Math.cos(d), dz: Math.sin(d) }
          st.ring.push({ t: 0, x, z })
          break
        }
      }
      // Fish rise at dawn and dusk.
      const h = env.uHours.value
      const twilight = Math.exp(-(((h - 7) / 1.5) ** 2)) + Math.exp(-(((h - 19.5) / 1.5) ** 2))
      st.next = (6 + Math.random() * 14) / (0.6 + twilight * 1.6)
    }

    if (st.jump) {
      const j = st.jump
      j.t += dt
      const u = j.t / JUMP
      if (u >= 1) {
        st.ring.push({ t: 0, x: j.x + j.dx * 0.55, z: j.z + j.dz * 0.55 })
        st.jump = null
        f.visible = false
      } else {
        const y = W - 0.05 + Math.sin(u * Math.PI) * 0.42
        f.visible = true
        f.position.set(j.x + j.dx * 0.55 * u, y, j.z + j.dz * 0.55 * u)
        f.rotation.set(-Math.cos(u * Math.PI) * 0.9, Math.atan2(j.dx, j.dz), Math.sin(u * 9) * 0.25, 'YXZ')
      }
    } else f.visible = false

    // Ripples: two rings, expanding and fading.
    st.ring = st.ring.filter((r) => (r.t += dt) < 1.6).slice(-2)
    const g = rings.current
    if (g)
      g.children.forEach((c, i) => {
        const r = st.ring[i]
        const m = res.ringMat[i]
        if (!r) {
          c.visible = false
          return
        }
        c.visible = true
        c.position.set(r.x, W + 0.012, r.z)
        c.scale.setScalar(0.05 + r.t * 0.32)
        m.opacity = 0.55 * (1 - r.t / 1.6) * (1 - env.uNight.value * 0.6)
      })
  })

  return (
    <group>
      <mesh ref={fish} geometry={res.fishGeo} material={res.fishMat} visible={false} castShadow />
      <group ref={rings}>
        {res.ringMat.map((m, i) => (
          <mesh key={i} geometry={res.ringGeo} material={m} visible={false} renderOrder={3} />
        ))}
      </group>
    </group>
  )
}
