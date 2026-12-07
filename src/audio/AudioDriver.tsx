import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { clock } from '../sim/clock'
import { env } from '../sim/env'
import { weather } from '../sim/weather'
import { smoothstep } from '../utils/math'
import { peekSoundscape, type SoundState } from './engine'

/** Feeds the soundscape from the simulation ~10× a second and fires thunder on strikes. */
export function AudioDriver() {
  const camera = useThree((s) => s.camera)
  const acc = useRef(0)

  useEffect(() => {
    const onStrike = (s: { to: { x: number; y: number; z: number } }) => {
      const snd = peekSoundscape()
      if (!snd) return
      const y = Number.isFinite(s.to.y) ? s.to.y : 0
      const d = Math.hypot(camera.position.x - s.to.x, camera.position.y - y, camera.position.z - s.to.z)
      snd.thunder(d)
    }
    weather.onStrike.add(onStrike)
    return () => {
      weather.onStrike.delete(onStrike)
    }
  }, [camera])

  useFrame((_, dt) => {
    acc.current += dt
    if (acc.current < 0.1) return
    const step = acc.current
    acc.current = 0
    const snd = peekSoundscape()
    if (!snd) return

    // Precipitation heard over the island: nearby raining clouds count most.
    let precip = 0
    for (const c of weather.clouds) {
      if (c.dying && c.appear < 0.05) continue
      const w = 1 - smoothstep(5, 13, Math.hypot(c.x, c.z))
      precip += c.precip * c.appear * w * 0.6
    }
    precip = Math.min(1, precip) * (0.35 + weather.current.precipitation * 0.65)
    const snow = env.uSnow.value
    const sw = env.uSeasonW.value
    const fire = weather.fires.reduce((m, f) => m + Math.max(0, f.strength) * f.size, 0)

    const state: SoundState = {
      wind: env.uWindStrength.value,
      gust: weather.gust.strength,
      rain: precip * (1 - snow),
      snow: precip * snow,
      night: env.uNight.value,
      ice: env.uIce.value,
      temperature: weather.temperature,
      spring: sw.x,
      summer: sw.y,
      autumn: sw.z,
      winter: sw.w,
      fire,
      fog: env.uFog.value,
      hours: clock.hours,
      zoom: Math.min(1, Math.max(0, (camera.position.length() - 11) / 35)),
    }
    snd.update(state, step)
  })

  return null
}
