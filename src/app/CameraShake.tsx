import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { Vector3 } from 'three'
import { shake } from '../world/fx/shake'

/**
 * Trauma-based camera shake: offsets the camera after the orbit controls update,
 * and removes the offset before they run next frame so controls never drift.
 */
export function CameraShake() {
  const camera = useThree((s) => s.camera)
  const last = useRef(new Vector3())

  useFrame(() => {
    camera.position.sub(last.current)
    last.current.set(0, 0, 0)
  }, -2)

  useFrame((_, dt) => {
    if (shake.trauma <= 0) return
    const t = performance.now() / 1000
    const k = shake.trauma * shake.trauma * 0.35
    last.current.set(
      Math.sin(t * 47.3) * k + Math.sin(t * 91.1) * k * 0.5,
      Math.sin(t * 53.7 + 1) * k * 0.7,
      Math.sin(t * 61.9 + 2) * k,
    )
    camera.position.add(last.current)
    shake.trauma = Math.max(0, shake.trauma - Math.min(dt, 0.1) * 1.6)
  }, 1)

  return null
}
