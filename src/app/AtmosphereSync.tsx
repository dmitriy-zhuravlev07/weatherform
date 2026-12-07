import { useFrame, useThree } from '@react-three/fiber'
import { Fog } from 'three'
import { env } from '../sim/env'

/** Keeps scene fog (color + distance) in sync with sky and weather. */
export function AtmosphereSync() {
  const scene = useThree((s) => s.scene)
  useFrame(() => {
    if (!(scene.fog instanceof Fog)) return
    scene.fog.color.copy(env.uFogColor.value)
    scene.fog.near = env.uFogNear.value
    scene.fog.far = env.uFogFar.value
  })
  return null
}
