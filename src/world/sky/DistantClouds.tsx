import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BufferGeometry, Euler, IcosahedronGeometry, Matrix4, type MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { atmosphere } from '../../sim/atmosphere'
import { TAU, mulberry32 } from '../../utils/math'

/**
 * Static backdrop clouds merged into one mesh (one draw call):
 * a sea of clouds far below the island plus a few puffs around the horizon.
 */
function buildClouds() {
  const rand = mulberry32(4242)
  const parts: BufferGeometry[] = []
  const m = new Matrix4()
  const q = new Quaternion()
  const e = new Euler()

  const addCluster = (cx: number, cy: number, cz: number, size: number, flat: number) => {
    const puffs = 4 + Math.floor(rand() * 4)
    for (let i = 0; i < puffs; i++) {
      const g = new IcosahedronGeometry(1, 1)
      const r = size * (0.55 + rand() * 0.5) * (i === 0 ? 1.25 : 1)
      const ox = (rand() - 0.5) * size * 2.6
      const oz = (rand() - 0.5) * size * 1.4
      const oy = (rand() - 0.2) * size * 0.35
      e.set(rand() * TAU, rand() * TAU, rand() * TAU)
      q.setFromEuler(e)
      m.compose(new Vector3(cx + ox, cy + oy, cz + oz), q, new Vector3(r, r * flat, r))
      g.applyMatrix4(m)
      parts.push(g)
    }
  }

  // Sea of clouds below.
  for (let i = 0; i < 26; i++) {
    const a = rand() * TAU
    const d = 26 + rand() * 120
    addCluster(Math.cos(a) * d, -26 - rand() * 18, Math.sin(a) * d, 5 + rand() * 7, 0.45)
  }
  // Horizon puffs.
  for (let i = 0; i < 10; i++) {
    const a = rand() * TAU
    const d = 110 + rand() * 60
    addCluster(Math.cos(a) * d, -4 + rand() * 26, Math.sin(a) * d, 6 + rand() * 6, 0.6)
  }

  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  merged.computeVertexNormals()
  return merged
}

export function DistantClouds() {
  const geometry = useMemo(buildClouds, [])
  const mat = useRef<MeshStandardMaterial>(null)

  // Clouds pick up the sky tint: warm at dusk, glowing white at noon, dim blue at night.
  useFrame(() => {
    if (!mat.current) return
    mat.current.emissive.copy(atmosphere.horizon)
    mat.current.emissiveIntensity = 0.12 + 0.2 * (1 - atmosphere.night)
  })

  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <meshStandardMaterial ref={mat} color="#ffffff" roughness={1} flatShading fog />
    </mesh>
  )
}
