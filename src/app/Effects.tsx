import { Bloom, EffectComposer, HueSaturation, N8AO, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useMemo } from 'react'
import { GradeEffect } from './Grade'
import { HeatHazeEffect } from './HeatHaze'
import { PROFILES, useQuality } from './quality'

/**
 * Post stack: ambient occlusion (grounds trees, houses and grass in soft contact shadow),
 * HDR bloom for lights, lightning and sun glints, heat shimmer, a soft tilt-shift band for the
 * miniature look, neutral tone mapping, colour grade, a touch of saturation, soft vignette.
 * Heavier passes scale with the quality level.
 */
export function Effects() {
  const level = useQuality((s) => s.level)
  const miniature = useQuality((s) => s.miniature)
  const q = PROFILES[level]
  const haze = useMemo(() => new HeatHazeEffect(), [])
  const grade = useMemo(() => new GradeEffect(), [])

  const passes = [
    q.ao ? (
      <N8AO
        key="ao"
        aoRadius={0.55}
        distanceFalloff={0.6}
        intensity={2.2}
        quality={q.ao}
        halfRes={level !== 'high'}
        depthAwareUpsampling
        color="#1d2a24"
      />
    ) : null,
    q.bloom ? <Bloom key="bloom" mipmapBlur intensity={0.65} luminanceThreshold={0.92} luminanceSmoothing={0.25} radius={0.75} /> : null,
    <primitive key="haze" object={haze} />,
    miniature && level !== 'low' ? <TiltShift2 key="tilt" blur={0.09} taper={0.75} start={[0, 0.48]} end={[1, 0.48]} samples={level === 'high' ? 10 : 6} /> : null,
    <ToneMapping key="tone" mode={ToneMappingMode.NEUTRAL} />,
    <primitive key="grade" object={grade} />,
    <HueSaturation key="sat" saturation={0.1} />,
    <Vignette key="vig" offset={0.3} darkness={0.45} />,
  ].filter((p): p is NonNullable<typeof p> => p !== null)

  return (
    // Remount on level/miniature change: multisampling and the pass list are fixed at creation.
    <EffectComposer key={`${level}-${miniature}`} multisampling={q.multisampling} enableNormalPass={false}>
      {passes}
    </EffectComposer>
  )
}
