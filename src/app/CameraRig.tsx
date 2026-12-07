import { OrbitControls } from '@react-three/drei'

/** Orbit camera with limits so the island always stays in frame. */
export function CameraRig() {
  return (
    <OrbitControls
      makeDefault
      target={[0, 0.2, 0]}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.6}
      zoomSpeed={0.8}
      enablePan={false}
      minDistance={11}
      maxDistance={46}
      minPolarAngle={0.12}
      maxPolarAngle={2.05}
    />
  )
}
