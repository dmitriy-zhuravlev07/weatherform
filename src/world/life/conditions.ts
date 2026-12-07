import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { smoothstep } from '../../utils/math'

/** How hard it is raining/snowing over the island right now (0..1). */
export function precipOverIsland() {
  let p = 0
  for (const c of weather.clouds) {
    if (c.dying && c.appear < 0.05) continue
    const w = 1 - smoothstep(5, 13, Math.hypot(c.x, c.z))
    p += c.precip * c.appear * w * 0.6
  }
  return Math.min(1, p)
}

/** Any thunderstorm cloud around. */
export function stormNearby() {
  return weather.clouds.some((c) => !c.dying && c.kind === 'storm' && c.appear > 0.3)
}

/** Smoothly approach a target at a given rate (per second). */
export function approach(v: number, target: number, rate: number, dt: number) {
  return v + (target - v) * (1 - Math.exp(-rate * dt))
}

/** Season weights as a plain object (spring, summer, autumn, winter). */
export function seasonWeights() {
  const s = env.uSeasonW.value
  return { spring: s.x, summer: s.y, autumn: s.z, winter: s.w }
}
