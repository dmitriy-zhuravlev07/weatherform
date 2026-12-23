import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { MOUSE, TOUCH, type Object3D, Plane, Raycaster, Vector2, Vector3 } from 'three'
import { notifyManual } from '../../sim/override'
import { useWeather } from '../../sim/weatherStore'
import { CLOUD_ALTITUDE, CLOUD_BOUNDS, type Cloud, weather, type WindTrail } from '../../sim/weather'
import { cloudPick, setHoveredCloud } from './Clouds'
import { CURSORS } from '../../ui/cursors'

/** Meshes the tools can target on the ground (island top, water). */
export const groundPick = new Set<Object3D>()
export const registerGround = (o: Object3D | null) => {
  if (o) groundPick.add(o)
}

/** Touch: how long (ms) a stroke waits for a second finger, and how far (px) a finger may slip and still count as a tap. */
const TOUCH_WAIT = 110
const TAP_SLOP = 12

/**
 * Mouse interaction for the weather tools. Left button acts with the current tool,
 * right button still orbits, wheel zooms (or resizes a cloud under the Cloud tool).
 */
export function WeatherTools() {
  const { camera, gl, controls } = useThree()
  const tool = useWeather((s) => s.tool)

  // Free the left button from the orbit controls while a tool is active.
  useEffect(() => {
    const c = controls as unknown as { mouseButtons?: Record<string, number>; touches?: Record<string, number> } | null
    if (!c?.mouseButtons) return
    // Touch: one finger uses the tool (or orbits with Look), two fingers always rotate + pinch-zoom.
    if (c.touches) {
      c.touches.ONE = tool === 'orbit' ? TOUCH.ROTATE : -1
      c.touches.TWO = TOUCH.DOLLY_ROTATE
    }
    c.mouseButtons.LEFT = tool === 'orbit' ? MOUSE.ROTATE : -1
    c.mouseButtons.RIGHT = MOUSE.ROTATE
    // Wheel press orbits too (scrolling still zooms) — handy while a tool is selected.
    c.mouseButtons.MIDDLE = MOUSE.ROTATE
    gl.domElement.style.cursor = CURSORS[tool]
  }, [tool, controls, gl])

  useEffect(() => {
    const el = gl.domElement
    const ray = new Raycaster()
    const ndc = new Vector2()
    const plane = new Plane(new Vector3(0, 1, 0), 0)
    const hit = new Vector3()
    const ui = () => useWeather.getState()

    let drag: { cloud: Cloud; dx: number; dz: number } | null = null
    let stroke: { screen: [number, number][]; world: { x: number; z: number }[]; start: Vector3; gust: boolean; trail: WindTrail | null } | null = null
    let fogPainting = false
    let toolPointer: number | null = null
    // Cursor feedback for camera moves: "rotating" while orbiting, a magnifier while scrolling.
    let orbiting = false
    let zoomTimer = 0
    const restCursor = () => {
      el.style.cursor = CURSORS[ui().tool]
    }
    const onCamDown = (e: PointerEvent) => {
      if (e.button === 1 || e.button === 2 || (e.button === 0 && ui().tool === 'orbit')) {
        orbiting = true
        el.style.cursor = CURSORS.rotating
      }
    }
    const onCamUp = () => {
      if (!orbiting) return
      orbiting = false
      restCursor()
    }
    const onZoomCursor = () => {
      if (orbiting || drag || stroke) return
      el.style.cursor = CURSORS.zoom
      clearTimeout(zoomTimer)
      zoomTimer = window.setTimeout(() => {
        zoomTimer = 0
        if (!orbiting) restCursor()
      }, 450)
    }
    const lastFog = new Vector3(1e9, 0, 0)

    const setRay = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
    }

    const pickCloud = (): Cloud | null => {
      if (!cloudPick.mesh) return null
      const hits = ray.intersectObject(cloudPick.mesh, false)
      for (const h of hits) {
        if (h.instanceId === undefined) continue
        const id = cloudPick.instanceToCloud[h.instanceId]
        const c = weather.clouds.find((cl) => cl.id === id && !cl.dying)
        if (c) return c
      }
      return null
    }

    const pickGround = (): Vector3 | null => {
      const hits = ray.intersectObjects([...groundPick], false)
      return hits.length ? hits[0].point.clone() : null
    }

    /** Ground hit, else a point on a horizontal plane at height y. */
    const groundOrPlane = (y: number) => {
      const g = pickGround()
      if (g) return g
      plane.constant = -y
      return ray.ray.intersectPlane(plane, new Vector3())
    }

    /** Where a new cloud should go: above the clicked ground, or on the cloud layer. */
    const pickSpot = () => {
      const p = groundOrPlane(CLOUD_ALTITUDE + 0.2)
      return p && Math.hypot(p.x, p.z) < CLOUD_BOUNDS - 2 ? p : null
    }

    const paintFog = () => {
      const g = pickGround()
      const size = ui().options.fogSize
      if (!g || g.distanceTo(lastFog) < 0.5 + size * 0.6) return
      lastFog.copy(g)
      weather.addFog(g.x, g.z, size * (0.8 + Math.random() * 0.4))
    }

    const capture = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId)
      toolPointer = e.pointerId
    }
    const release = (e: PointerEvent) => {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    }

    // Touches in progress: a second finger means a camera gesture, not a tool stroke.
    const touches = new Set<number>()
    // One finger down with a tool: held back for a moment in case a second finger joins to move the camera.
    let waiting: { e: PointerEvent; stroke: boolean; timer: number } | null = null
    const startWaiting = () => {
      if (!waiting) return
      const { e, timer } = waiting
      clearTimeout(timer)
      waiting = null
      begin(e)
    }
    const cancelTool = () => {
      if (waiting) clearTimeout(waiting.timer)
      waiting = null
      toolPointer = null
      if (stroke) {
        if (stroke.trail) weather.releaseTrail(stroke.trail)
        stroke = null
        ui().setStroke(null)
      }
      fogPainting = false
      drag = null
      if (!orbiting && !zoomTimer) restCursor()
    }
    const onTouchEnd = (e: PointerEvent) => {
      touches.delete(e.pointerId)
    }
    const onToolCancel = (e: PointerEvent) => {
      if (e.pointerId === toolPointer || (e.type === 'pointercancel' && e.pointerId === waiting?.e.pointerId)) cancelTool()
    }
    const onBlur = () => {
      touches.clear()
      onCamUp()
      cancelTool()
    }

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.add(e.pointerId)
        if (touches.size > 1) {
          cancelTool()
          return
        }
        const t = ui().tool
        if (e.button !== 0 || t === 'orbit') return
        setRay(e)
        // Wind, fog and moving a cloud follow the finger, so they start by themselves; the rest wait for the tap to end.
        const stroke = t === 'wind' || t === 'fog' || (t === 'cloud' && !!pickCloud())
        waiting = { e, stroke, timer: stroke ? window.setTimeout(startWaiting, TOUCH_WAIT) : 0 }
        return
      }
      begin(e)
    }

    /** Use the current tool at the pointer. */
    const begin = (e: PointerEvent) => {
      const t = ui().tool
      if (e.button !== 0 || t === 'orbit' || toolPointer !== null) return
      notifyManual('tool')
      setRay(e)
      const cloud = pickCloud()
      if (t === 'cloud') {
        if (cloud) {
          plane.constant = -cloud.y
          if (ray.ray.intersectPlane(plane, hit)) drag = { cloud, dx: cloud.x - hit.x, dz: cloud.z - hit.z }
          el.style.cursor = CURSORS.move
          cloud.auto = false
          capture(e)
        } else {
          const s = pickSpot()
          if (s) weather.addCloud(s.x, s.z, ui().options.cloudKind)
        }
      } else if (t === 'rain') {
        if (cloud) weather.setKind(cloud, cloud.kind === 'fair' ? 'rain' : cloud.kind === 'rain' ? 'storm' : 'fair')
        else {
          const s = pickSpot()
          if (s) weather.addCloud(s.x, s.z, 'rain')
        }
      } else if (t === 'lightning') {
        if (cloud) {
          weather.setKind(cloud, 'storm')
          weather.strike(cloud.x + (Math.random() - 0.5) * cloud.size, Number.NaN, cloud.z + (Math.random() - 0.5) * cloud.size, cloud)
        } else {
          const g = pickGround()
          if (g) weather.strike(g.x, g.y, g.z)
        }
      } else if (t === 'wind') {
        const p = groundOrPlane(1)
        if (p) {
          const gust = ui().options.windMode === 'gust' || e.shiftKey
          stroke = { screen: [[e.clientX, e.clientY]], world: [{ x: p.x, z: p.z }], start: p, gust, trail: null }
          // Path mode: no drawing, the wind itself follows the pointer live. Gust mode previews an arrow.
          if (gust) ui().setStroke({ points: stroke.screen, mode: 'gust' })
          capture(e)
        }
      } else if (t === 'fog') {
        fogPainting = true
        lastFog.set(1e9, 0, 0)
        paintFog()
        capture(e)
      } else if (t === 'clear') {
        if (e.shiftKey) weather.clearAll()
        else if (cloud) weather.dissipate(cloud)
      }
      e.preventDefault()
    }

    const onMove = (e: PointerEvent) => {
      if (waiting) {
        if (e.pointerId !== waiting.e.pointerId) return
        const moved = Math.hypot(e.clientX - waiting.e.clientX, e.clientY - waiting.e.clientY)
        if (moved < TAP_SLOP) return
        if (waiting.stroke) startWaiting()
        else waiting = null
      }
      if (toolPointer !== null && e.pointerId !== toolPointer) return
      const t = ui().tool
      setRay(e)
      if (stroke) {
        if (stroke.gust) {
          stroke.screen = [stroke.screen[0], [e.clientX, e.clientY]]
          ui().setStroke({ points: stroke.screen, mode: 'gust' })
          return
        }
        const p = groundOrPlane(1)
        const lw = stroke.trail ? stroke.trail.pts[stroke.trail.pts.length - 1] : stroke.world[stroke.world.length - 1]
        if (p && Math.hypot(p.x - lw.x, p.z - lw.z) > 0.3) {
          if (stroke.trail) weather.extendTrail(stroke.trail, p.x, p.z)
          else {
            const strength = 0.5 + ui().options.windStrength * 0.5
            stroke.trail = weather.addTrail([lw, { x: p.x, z: p.z }], strength, true)
          }
        }
        return
      }
      if (fogPainting) {
        paintFog()
        return
      }
      if (drag) {
        plane.constant = -drag.cloud.y
        if (ray.ray.intersectPlane(plane, hit)) {
          const x = hit.x + drag.dx
          const z = hit.z + drag.dz
          const d = Math.hypot(x, z)
          const k = d > CLOUD_BOUNDS - 2.5 ? (CLOUD_BOUNDS - 2.5) / d : 1
          drag.cloud.x = x * k
          drag.cloud.z = z * k
        }
        return
      }
      if (t === 'orbit' || e.buttons) {
        setHoveredCloud(-1)
        return
      }
      const c = pickCloud()
      setHoveredCloud(c ? c.id : -1)
      if (!orbiting && !zoomTimer) el.style.cursor = c && t === 'cloud' ? CURSORS.move : CURSORS[t]
    }

    const onUp = (e: PointerEvent) => {
      if (waiting?.e.pointerId === e.pointerId) startWaiting()
      if (e.pointerId !== toolPointer || e.button !== 0) return
      toolPointer = null
      release(e)
      if (stroke) {
        const s = stroke
        stroke = null
        ui().setStroke(null)
        setRay(e)
        const strength = ui().options.windStrength
        if (s.trail) weather.releaseTrail(s.trail)
        else if (s.gust) {
          const end = groundOrPlane(1)
          const px = Math.hypot(e.clientX - s.screen[0][0], e.clientY - s.screen[0][1])
          let dx = end ? end.x - s.start.x : 0
          let dz = end ? end.z - s.start.z : 0
          if (Math.hypot(dx, dz) < 0.2 || px < 12) {
            const a = (weather.current.windDir * Math.PI) / 180
            dx = Math.cos(a)
            dz = Math.sin(a)
          }
          weather.blow(dx, dz, Math.min(1, Math.max(0.25, px / 320)) * (0.5 + strength * 0.5))
        }
        useWeather.setState({ settings: { ...weather.target }, preset: null })
        return
      }
      fogPainting = false
      drag = null
    }

    // Wheel over a cloud with the Cloud tool resizes it instead of zooming.
    const onWheel = (e: WheelEvent) => {
      if (ui().tool !== 'cloud') return
      setRay(e)
      const c = pickCloud()
      if (!c) return
      c.size = Math.min(2.6, Math.max(0.7, c.size * (e.deltaY > 0 ? 0.92 : 1.08)))
      e.preventDefault()
      e.stopImmediatePropagation()
    }

    // Block the browser's middle-click autoscroll so wheel-drag can orbit.
    const noAutoscroll = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    }
    el.addEventListener('mousedown', noAutoscroll)
    el.addEventListener('pointerdown', onCamDown)
    window.addEventListener('pointerup', onCamUp)
    window.addEventListener('pointercancel', onCamUp)
    window.addEventListener('pointerup', onTouchEnd)
    window.addEventListener('pointercancel', onTouchEnd)
    window.addEventListener('blur', onBlur)
    el.addEventListener('wheel', onZoomCursor, { passive: true })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onToolCancel)
    el.addEventListener('lostpointercapture', onToolCancel)
    el.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => {
      el.removeEventListener('mousedown', noAutoscroll)
      el.removeEventListener('pointerdown', onCamDown)
      window.removeEventListener('pointerup', onCamUp)
      window.removeEventListener('pointercancel', onCamUp)
      window.removeEventListener('pointerup', onTouchEnd)
      window.removeEventListener('pointercancel', onTouchEnd)
      window.removeEventListener('blur', onBlur)
      el.removeEventListener('wheel', onZoomCursor)
      clearTimeout(zoomTimer)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onToolCancel)
      el.removeEventListener('lostpointercapture', onToolCancel)
      el.removeEventListener('wheel', onWheel, { capture: true })
      cancelTool()
    }
  }, [camera, gl])

  return null
}
