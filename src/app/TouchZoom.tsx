import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

/** Fingers must spread or close this much (px) before a two-finger gesture starts to zoom. */
const PINCH_SLOP = 22
/** Travel (px) after which the reference is taken again, so a slow drift during a long swipe never adds up to a pinch. */
const SWIPE_RESET = 36
/** Fingers held together are only a few px apart; without a floor tiny changes would zoom wildly. */
const MIN_SPREAD = 70

/**
 * Two fingers on the scene: swipe them together to rotate, pinch to zoom.
 * OrbitControls does the rotation but zooms on any change of distance, so a swipe also crept in and out.
 * Here its touch zoom is paused and replaced by one that waits for a real pinch.
 */
export function TouchZoom() {
  const { gl, controls } = useThree()

  useEffect(() => {
    const ctl = controls as unknown as OrbitControlsImpl | null
    if (!ctl) return
    const el = gl.domElement
    const fingers = new Map<number, { x: number; y: number }>()
    let ref = { spread: 0, x: 0, y: 0 }
    let pinching = false
    let last = 0

    const measure = () => {
      const [a, b] = [...fingers.values()]
      return { spread: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
    const restart = () => {
      pinching = false
      ctl.enableZoom = fingers.size < 2
      if (fingers.size === 2) ref = measure()
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      restart()
    }
    const onMove = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId)
      if (!f) return
      f.x = e.clientX
      f.y = e.clientY
      if (fingers.size !== 2 || !ctl.enabled) return
      const now = measure()
      if (!pinching) {
        const spread = Math.abs(now.spread - ref.spread)
        const travel = Math.hypot(now.x - ref.x, now.y - ref.y)
        if (spread > PINCH_SLOP && spread > travel) {
          pinching = true
          last = now.spread
        } else if (travel > SWIPE_RESET) ref = now
        return
      }
      // Counted from where the pinch was recognised, so the view doesn't jump.
      ctl.dollyOut(Math.pow(Math.max(MIN_SPREAD, now.spread) / Math.max(MIN_SPREAD, last), ctl.zoomSpeed))
      last = now.spread
    }
    const onEnd = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId)) restart()
    }
    const onBlur = () => {
      fingers.clear()
      restart()
    }

    // Capture: zoom has to be paused before OrbitControls sees the second finger.
    el.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    window.addEventListener('blur', onBlur)
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('blur', onBlur)
      ctl.enableZoom = true
    }
  }, [gl, controls])

  return null
}
