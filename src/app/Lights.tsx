import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PROFILES, useQuality } from './quality'
import { Color, type DirectionalLight, type HemisphereLight } from 'three'
import { atmosphere } from '../sim/atmosphere'
import { env } from '../sim/env'

const GROUND = new Color('#b5a88a')
const GROUND_NIGHT = new Color('#1c2236')

/** Key light (sun/moon) + sky ambient + soft bounce from the cloud sea, all driven by the sim. */
export function Lights() {
  const key = useRef<DirectionalLight>(null)
  const hemi = useRef<HemisphereLight>(null)
  const bounce = useRef<DirectionalLight>(null)
  const level = useQuality((s) => s.level)

  // Shadow resolution and softness follow the quality level; the map is rebuilt on change.
  useEffect(() => {
    const l = key.current
    if (!l) return
    const q = PROFILES[level]
    l.shadow.mapSize.set(q.shadowSize, q.shadowSize)
    l.shadow.radius = q.softShadows ? 3.5 : 1
    l.shadow.blurSamples = q.softShadows ? 12 : 4
    l.shadow.map?.dispose()
    l.shadow.map = null
  }, [level])

  useFrame(() => {
    const a = atmosphere
    if (key.current) {
      const d = env.uLightDir.value
      key.current.position.set(d.x * 30, Math.max(d.y, 0.02) * 30, d.z * 30)
      const c = env.uLightColor.value
      const intensity = Math.max(c.r, c.g, c.b)
      key.current.intensity = intensity
      if (intensity > 0) key.current.color.setRGB(c.r / intensity, c.g / intensity, c.b / intensity)
    }
    if (hemi.current) {
      hemi.current.color.copy(a.ambient)
      hemi.current.groundColor.copy(GROUND).lerp(GROUND_NIGHT, a.night)
      hemi.current.intensity = a.ambientIntensity
    }
    if (bounce.current) {
      bounce.current.color.copy(a.horizon).lerp(a.bottom, 0.5)
      bounce.current.intensity = 0.25 + 0.45 * (1 - a.night)
    }
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#d6e8ff', '#b5a88a', 1.15]} />
      <directionalLight
        ref={key}
        position={[14, 20, 9]}
        intensity={2.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
      />
      {/* Soft bounce from the cloud sea below, so the underside isn't a black blob. */}
      <directionalLight ref={bounce} position={[-6, -12, -3]} intensity={0.7} color="#f0e6da" />
    </>
  )
}
