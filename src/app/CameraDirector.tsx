import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { type PerspectiveCamera, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useDirector, VIEWS, type ViewSpec } from './director'
import { useQuality } from './quality'

const DEG = Math.PI / 180
const IDLE_SECONDS = 30
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const wrapDeg = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180

interface Pose {
  target: Vector3
  az: number
  polar: number
  dist: number
}

interface Flight {
  from: Pose
  to: Pose
  t: number
  dur: number
  intro: boolean
}

/**
 * Portrait screens see much less sideways: widen the lens a bit and step back, so the island
 * still fits on a phone held upright. Returns [fov, distance factor].
 */
export function framing(aspect: number): [number, number] {
  if (aspect >= 1) return [38, 1]
  const k = 1 - aspect
  return [38 + k * 26, 1 + k * 1.1]
}

const poseOf = (v: ViewSpec, distK = 1): Pose => ({ target: new Vector3(...v.target), az: v.az, polar: v.polar, dist: v.dist * distK })

/**
 * Camera choreography: waits for the first compiled frames (then hides the boot screen),
 * flies the intro, flies to bookmarks on request, and starts a slow tour after a while idle.
 * Any user input cancels a flight or the tour.
 */
export function CameraDirector() {
  const { camera, gl, scene, controls } = useThree()
  const flight = useRef<Flight | null>(null)
  const lastInput = useRef(performance.now())
  const frames = useRef(0)
  const request = useDirector((s) => s.request)
  const phase = useDirector((s) => s.phase)

  const ctl = controls as unknown as OrbitControlsImpl | null
  const distK = useRef(1)
  const aspect = useRef(0)

  const currentPose = (): Pose => {
    const t = ctl ? ctl.target.clone() : new Vector3()
    const off = camera.position.clone().sub(t)
    const dist = off.length()
    return { target: t, az: Math.atan2(off.x, off.z) / DEG, polar: Math.acos(Math.min(1, Math.max(-1, off.y / dist))) / DEG, dist }
  }

  const apply = (p: Pose) => {
    const az = p.az * DEG
    const po = p.polar * DEG
    camera.position.set(p.target.x + p.dist * Math.sin(po) * Math.sin(az), p.target.y + p.dist * Math.cos(po), p.target.z + p.dist * Math.sin(po) * Math.cos(az))
    if (ctl) {
      ctl.target.copy(p.target)
      ctl.update()
    } else camera.lookAt(p.target)
  }

  const startFlight = (to: Pose, intro = false) => {
    const from = currentPose()
    const span = Math.abs(wrapDeg(to.az - from.az)) / 120 + from.target.distanceTo(to.target) / 10 + Math.abs(to.dist - from.dist) / 30
    flight.current = { from, to, t: 0, dur: intro ? 4.2 : Math.min(3.2, Math.max(1.4, 1.2 + span)), intro }
    if (ctl) ctl.enabled = intro ? false : ctl.enabled
  }

  // Boot → intro: place the camera high and far, compile everything, then go.
  useEffect(() => {
    if (!ctl) return
    ctl.maxDistance = 90
    ctl.minDistance = 9
    apply({ target: new Vector3(0, 0.6, 0), az: -70, polar: 22, dist: 74 })
    // Compile shaders up front so the intro doesn't stutter.
    gl.compile(scene, camera)
  }, [ctl])

  // Bookmark requests.
  useEffect(() => {
    const v = useDirector.getState().view
    if (request === 0 || !v || !VIEWS[v]) return
    useDirector.getState().setTouring(false)
    startFlight(poseOf(VIEWS[v], distK.current))
  }, [request])

  // User input: cancel flights/tour, reset the idle timer; skip the intro on click/key.
  useEffect(() => {
    const onInput = () => {
      lastInput.current = performance.now()
      const d = useDirector.getState()
      if (d.touring) {
        d.setTouring(false)
        if (ctl) ctl.autoRotate = false
      }
      const f = flight.current
      if (f?.intro) {
        apply(f.to)
        flight.current = null
        finishIntro()
      }
    }
    const onCanvasInput = () => {
      onInput()
      if (flight.current && !flight.current.intro) {
        flight.current = null
      }
      if (useDirector.getState().phase === 'ready') useDirector.getState().setView(null)
    }
    const el = gl.domElement
    window.addEventListener('keydown', onInput)
    window.addEventListener('pointerdown', onInput)
    el.addEventListener('pointerdown', onCanvasInput)
    el.addEventListener('wheel', onCanvasInput, { passive: true })
    return () => {
      window.removeEventListener('keydown', onInput)
      window.removeEventListener('pointerdown', onInput)
      el.removeEventListener('pointerdown', onCanvasInput)
      el.removeEventListener('wheel', onCanvasInput)
    }
  }, [gl, ctl])

  const finishIntro = () => {
    if (ctl) {
      ctl.enabled = true
      ctl.maxDistance = 46 * distK.current
    }
    useDirector.getState().setPhase('ready')
  }

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const d = useDirector.getState()

    // Re-frame for the screen shape (rotating a phone, resizing a window).
    const cam = camera as PerspectiveCamera
    if (cam.aspect !== aspect.current) {
      aspect.current = cam.aspect
      const [fov, k] = framing(cam.aspect)
      cam.fov = fov
      cam.updateProjectionMatrix()
      distK.current = k
      if (ctl && d.phase === 'ready') ctl.maxDistance = 46 * k
    }

    // Wait for a few real frames after mount, then lift the boot screen and start the intro.
    if (d.phase === 'boot') {
      if (++frames.current === 3) {
        d.setPhase('intro')
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if (reduce) {
          apply(poseOf(VIEWS.overview, distK.current))
          finishIntro()
        } else startFlight(poseOf(VIEWS.overview, distK.current), true)
      }
      return
    }

    const f = flight.current
    if (f) {
      f.t += dt
      const k = ease(Math.min(1, f.t / f.dur))
      const az = f.from.az + wrapDeg(f.to.az - f.from.az) * k
      // Lift a little mid-flight so long moves arc over the island instead of cutting through it.
      const lift = Math.sin(k * Math.PI) * (f.intro ? 0 : Math.min(8, f.from.target.distanceTo(f.to.target) * 0.4))
      apply({
        target: f.from.target.clone().lerp(f.to.target, k),
        az,
        polar: f.from.polar + (f.to.polar - f.from.polar) * k - lift,
        dist: f.from.dist + (f.to.dist - f.from.dist) * k + lift * 0.8,
      })
      if (f.t >= f.dur) {
        flight.current = null
        if (f.intro) finishIntro()
      }
      return
    }

    // Idle tour: after a while without input, glide back to the overview and orbit slowly.
    if (d.phase === 'ready' && ctl && useQuality.getState().idleTour && !d.touring && performance.now() - lastInput.current > IDLE_SECONDS * 1000) {
      d.setTouring(true)
      if (d.view !== 'overview') {
        useDirector.setState({ view: 'overview' })
        startFlight(poseOf(VIEWS.overview, distK.current))
      }
      ctl.autoRotate = true
      ctl.autoRotateSpeed = 0.35
    }
  })

  // Keep the phase in sync if this remounts mid-intro.
  useEffect(() => {
    if (phase === 'ready' && ctl) ctl.enabled = true
  }, [phase, ctl])

  return null
}
