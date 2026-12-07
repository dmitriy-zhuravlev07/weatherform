import { useLayoutEffect, useRef } from 'react'
import { Color, type BufferGeometry, type InstancedMesh, type Material, Matrix4, Quaternion, Vector3 } from 'three'
import type { Placement } from './scatter'

const _m = new Matrix4()
const _q = new Quaternion()
const _p = new Vector3()
const _s = new Vector3()
const _up = new Vector3(0, 1, 0)

interface Props {
  geometry: BufferGeometry
  material: Material
  items: Placement[]
  castShadow?: boolean
  receiveShadow?: boolean
  /** Optional per-instance color (multiplies vertex colors). */
  colors?: Color[]
}

/** One InstancedMesh for a list of placements. */
export function Instanced({ geometry, material, items, castShadow = true, receiveShadow = true, colors }: Props) {
  const ref = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const im = ref.current
    if (!im) return
    items.forEach((it, i) => {
      _q.setFromAxisAngle(_up, it.rot)
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s.setScalar(it.scale))
      im.setMatrixAt(i, _m)
      if (colors) im.setColorAt(i, colors[i % colors.length])
    })
    im.count = items.length
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    im.computeBoundingSphere()
  }, [items, colors])

  if (items.length === 0) return null
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  )
}
