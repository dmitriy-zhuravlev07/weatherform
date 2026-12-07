import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { peekSoundscape } from '../audio/engine'
import { env } from '../sim/env'
import { useSim } from '../sim/store'
import { useWeather } from '../sim/weatherStore'
import { type PresetName, weather } from '../sim/weather'

/**
 * Dev only: exposes scene internals on window and an event bridge so tools running
 * in an isolated JS world (where page globals are invisible) can drive the scene:
 *   window.dispatchEvent(new CustomEvent('wf:view', { detail: '[azimuthDeg, polarDeg, dist]' }))
 *   window.dispatchEvent(new CustomEvent('wf:time', { detail: '20.5' }))
 *   window.dispatchEvent(new CustomEvent('wf:wind', { detail: '0.8' }))
 */
export function DevHooks() {
  const state = useThree()
  useEffect(() => {
    /** Run the full frame loop (sim + composer) — a hidden pane barely ticks on its own. */
    const frame = (n = 2) => {
      for (let i = 0; i < n; i++) state.advance(performance.now() + i * 16)
    }
    const view = (azimuthDeg: number, polarDeg: number, dist: number) => {
      const az = (azimuthDeg * Math.PI) / 180
      const po = (polarDeg * Math.PI) / 180
      const t = { x: 0, y: 0.2, z: 0 }
      state.camera.position.set(
        t.x + dist * Math.sin(po) * Math.sin(az),
        t.y + dist * Math.cos(po),
        t.z + dist * Math.sin(po) * Math.cos(az),
      )
      state.camera.lookAt(t.x, t.y, t.z)
      ;(state.controls as unknown as { update?: () => void })?.update?.()
      frame()
    }
    ;(window as unknown as { __wf: unknown }).__wf = { state, frame, view }

    const onView = (e: Event) => {
      const [az, po, d] = JSON.parse(String((e as CustomEvent).detail)) as number[]
      view(az, po, d)
    }
    const onTime = (e: Event) => {
      useSim.getState().setHours(Number((e as CustomEvent).detail))
      frame()
    }
    const onWind = (e: Event) => {
      useWeather.getState().set({ wind: Number((e as CustomEvent).detail) })
      frame()
    }
    // 'wf:preset' 'storm'
    const onPreset = (e: Event) => {
      useWeather.getState().applyPreset(String((e as CustomEvent).detail) as PresetName)
      frame()
    }
    // 'wf:run' '8' → simulate N seconds in 50 ms steps (hidden pane barely ticks).
    const onRun = (e: Event) => {
      const secs = Number((e as CustomEvent).detail)
      // R3F takes delta from its clock, so pin it to 50 ms while fast-forwarding.
      const clock = state.clock as unknown as { getDelta: () => number }
      const orig = clock.getDelta
      clock.getDelta = () => 0.05
      const t0 = performance.now()
      try {
        for (let i = 1; i <= secs * 20; i++) state.advance(t0 + i * 50)
      } finally {
        clock.getDelta = orig
      }
    }
    // 'wf:dump' → writes weather state as JSON into <body data-wf>, readable from isolated worlds.
    const onDump = () => {
      // Count one whole frame (scene + every post pass) instead of just the last pass.
      const info = state.gl.info
      info.autoReset = false
      info.reset()
      frame(1)
      const render = { calls: info.render.calls, tris: info.render.triangles, programs: info.programs?.length, geos: info.memory.geometries, tex: info.memory.textures }
      info.autoReset = true
      document.body.dataset.wf = JSON.stringify({
        clouds: weather.clouds.map((c) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), kind: c.kind, appear: +c.appear.toFixed(2), precip: +c.precip.toFixed(2), dying: c.dying, size: +c.size.toFixed(2) })),
        current: weather.current,
        overcast: weather.overcast,
        gloom: weather.gloom,
        fires: weather.fires.map((f) => ({ x: +f.x.toFixed(2), y: +f.y.toFixed(2), z: +f.z.toFixed(2), s: +f.strength.toFixed(2) })),
        wind: env.uWindStrength.value,
        fogBanks: weather.fogBanks.length,
        render,
        cam: state.camera.position.toArray().map((v) => +v.toFixed(2)),
        near: (state.camera as unknown as { near: number }).near,
        fog: +env.uFog.value.toFixed(3),
        trails: weather.trails.length,
        audio: peekSoundscape()?.ctx.state ?? 'none',
        audioTime: peekSoundscape()?.ctx.currentTime ?? 0,
        audioReady: peekSoundscape()?.ready ?? false,
      })
    }
    const onDay = (e: Event) => {
      useSim.getState().setDayOfYear(Number((e as CustomEvent).detail))
      frame()
    }
    // 'wf:layers' → list scene children into <body data-wf-layers>; 'wf:hide' '[1,4]' toggles visibility.
    const onLayers = () => {
      document.body.dataset.wfLayers = JSON.stringify(
        state.scene.children.map((c, i) => {
          let tris = 0
          c.traverse((o) => {
            const g = (o as unknown as { geometry?: { index?: { count: number }; attributes?: { position?: { count: number } } } }).geometry
            if (g) tris += (g.index?.count ?? g.attributes?.position?.count ?? 0) / 3
          })
          return `${i}:${c.type}:${c.name}:${c.visible ? 'on' : 'off'}:${Math.round(tris)}`
        }),
      )
    }
    const onHide = (e: Event) => {
      const ids = JSON.parse(String((e as CustomEvent).detail)) as number[]
      ids.forEach((i) => {
        const c = state.scene.children[i]
        if (c) c.visible = !c.visible
      })
      frame()
    }
    const handlers: [string, (e: Event) => void][] = [
      ['wf:layers', onLayers],
      ['wf:hide', onHide],
      ['wf:day', onDay],
      ['wf:dump', onDump],
      ['wf:view', onView],
      ['wf:time', onTime],
      ['wf:wind', onWind],
      ['wf:preset', onPreset],
      ['wf:run', onRun],
    ]
    handlers.forEach(([n, h]) => window.addEventListener(n, h))
    ;(window as unknown as { __wfEnv: unknown }).__wfEnv = env
    return () => handlers.forEach(([n, h]) => window.removeEventListener(n, h))
  }, [state])
  return null
}
