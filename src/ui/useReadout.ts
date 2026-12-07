import { useEffect, useState } from 'react'
import { env } from '../sim/env'
import { weather } from '../sim/weather'

export interface Readout {
  temperature: number
  /** km/h */
  windKmh: number
  windDir: number
  condition: string
  icon: string
}

const COMPASS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']

export function compass(deg: number) {
  return COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8]
}

function describe(): Pick<Readout, 'condition' | 'icon'> {
  const night = env.uNight.value > 0.6
  let precip = 0
  let storm = false
  for (const c of weather.clouds) {
    if (c.dying) continue
    precip = Math.max(precip, c.precip * c.appear)
    if (c.kind === 'storm' && c.appear > 0.5) storm = true
  }
  const snow = env.uSnow.value > 0.5
  if (weather.fires.length && !precip) return { condition: 'Wildfire', icon: 'heat' }
  if (storm) return { condition: 'Thunderstorm', icon: 'storm' }
  if (precip > 0.2) {
    const strength = precip * (0.2 + weather.current.precipitation)
    return snow
      ? { condition: strength > 0.8 ? 'Heavy snow' : 'Snow', icon: 'snow' }
      : { condition: strength > 0.8 ? 'Heavy rain' : 'Light rain', icon: 'rain' }
  }
  if (env.uFog.value > 0.45) return { condition: 'Fog', icon: 'fog' }
  if (env.uHeat.value > 0.6) return { condition: 'Scorching', icon: 'heat' }
  if (env.uWindStrength.value > 0.7) return { condition: 'Gale', icon: 'wind' }
  if (weather.overcast > 0.65) return { condition: 'Overcast', icon: 'cloudy' }
  if (weather.overcast > 0.2) return { condition: night ? 'Partly cloudy night' : 'Partly cloudy', icon: night ? 'moon' : 'partly' }
  return { condition: night ? 'Clear night' : 'Clear', icon: night ? 'moon' : 'sun' }
}

/** Live summary of the weather, polled a few times a second (no per-frame React renders). */
export function useReadout(): Readout {
  const read = (): Readout => ({
    temperature: weather.temperature,
    windKmh: env.uWindStrength.value * 62,
    windDir: weather.current.windDir,
    ...describe(),
  })
  const [r, setR] = useState(read)
  useEffect(() => {
    const id = setInterval(() => setR(read()), 300)
    return () => clearInterval(id)
  }, [])
  return r
}
