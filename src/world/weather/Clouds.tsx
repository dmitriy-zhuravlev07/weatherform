import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, IcosahedronGeometry, type InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, Euler } from 'three'
import { atmosphere } from '../../sim/atmosphere'
import { MAX_CLOUDS, env } from '../../sim/env'
import { weather } from '../../sim/weather'

const MAX_PUFFS = MAX_CLOUDS * 16

/** Lets the weather tools map a raycast hit (instanceId) back to a cloud. */
export const cloudPick = {
  mesh: null as InstancedMesh | null,
  instanceToCloud: new Int32Array(MAX_PUFFS).fill(-1),
}

const WHITE = new Color('#ffffff')
const RAIN = new Color('#8f98a3')
const STORM = new Color('#4a505c')
const HOVER = new Color('#fff4d6')
const GLOW = new Color(2.6, 2.7, 3.4)

export let hoveredCloudId = -1
export function setHoveredCloud(id: number) {
  hoveredCloudId = id
}

/** Weather clouds: clusters of faceted puffs, one InstancedMesh, casting soft shadows on the island. */
export function Clouds() {
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 1), [])
  const material = useMemo(() => new MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const tmp = useMemo(
    () => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(), c: new Color(), b: new Color(), e: new Euler() }),
    [],
  )

  useFrame(() => {
    const im = mesh.current
    if (!im) return
    cloudPick.mesh = im
    const t = env.uTime.value
    const { m, q, p, s, b, e } = tmp
    let n = 0
    for (const cl of weather.clouds) {
      const grow = cl.appear * cl.appear * (3 - 2 * cl.appear)
      const base = b.copy(WHITE)
      if (cl.dark < 0.6) base.lerp(RAIN, cl.dark / 0.6)
      else base.copy(RAIN).lerp(STORM, (cl.dark - 0.6) / 0.4)
      for (const pf of cl.puffs) {
        if (n >= MAX_PUFFS) break
        const bob = Math.sin(t * 0.4 + pf.phase) * 0.06 * cl.size
        const r = pf.r * cl.size * (0.35 + 0.65 * grow) * (1 + 0.04 * Math.sin(t * 0.6 + pf.phase * 2))
        p.set(cl.x + pf.ox * cl.size, cl.y + pf.oy * cl.size + bob, cl.z + pf.oz * cl.size)
        e.set(pf.phase, pf.phase * 1.7, 0)
        q.setFromEuler(e)
        // Flatter bottoms, puffier tops.
        s.set(r, r * (pf.oy < 0 ? 0.55 : 0.75), r)
        m.compose(p, q, s)
        im.setMatrixAt(n, m)
        const shade = pf.oy < 0 ? 0.88 : 1
        tmp.c.copy(base).multiplyScalar(shade)
        if (cl.id === hoveredCloudId) tmp.c.lerp(HOVER, 0.35)
        // Lightning glowing inside the cloud (HDR → bloom), strongest in the lower puffs.
        if (cl.glow > 0) tmp.c.lerp(GLOW, cl.glow * (pf.oy < 0.3 ? 0.9 : 0.5))
        im.setColorAt(n, tmp.c)
        cloudPick.instanceToCloud[n] = cl.id
        n++
      }
    }
    im.count = n
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    im.computeBoundingSphere()
    material.emissive.copy(atmosphere.horizon).multiplyScalar(0.12 * (1 - atmosphere.night * 0.7))
  })

  return (
    <instancedMesh ref={mesh} args={[geometry, material, MAX_PUFFS]} castShadow frustumCulled={false}>
      <instancedBufferAttribute attach="instanceColor" args={[new Float32Array(MAX_PUFFS * 3).fill(1), 3]} />
    </instancedMesh>
  )
}
