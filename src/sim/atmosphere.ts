import { Color } from 'three'
import { clamp, smoothstep } from '../utils/math'

/**
 * Sky & light palette keyed by sun elevation (sin of altitude, −1..1).
 * Interpolated piecewise-linearly.
 */
interface Key {
  e: number
  top: string
  horizon: string
  bottom: string
  sun: string
  ambient: string
}

const KEYS: Key[] = [
  { e: -0.35, top: '#0a1330', horizon: '#1b2a4c', bottom: '#0d1630', sun: '#9fb4ff', ambient: '#25345e' },
  { e: -0.12, top: '#16224a', horizon: '#3d3f6e', bottom: '#1a2142', sun: '#9fb4ff', ambient: '#34406e' },
  { e: -0.03, top: '#2f3f78', horizon: '#d87a63', bottom: '#4a4a72', sun: '#ff9a6a', ambient: '#7d75a0' },
  { e: 0.06, top: '#5f86c2', horizon: '#f7b07c', bottom: '#b49aa0', sun: '#ffb27a', ambient: '#bcaab6' },
  { e: 0.22, top: '#6ea9e2', horizon: '#f1dcc6', bottom: '#a9c0dc', sun: '#ffe7cc', ambient: '#c4d4ea' },
  { e: 0.55, top: '#5c9fe0', horizon: '#d9e8f3', bottom: '#9fbde0', sun: '#fff4e4', ambient: '#d2e2f6' },
  { e: 1.0, top: '#5296dc', horizon: '#d4e5f2', bottom: '#9ab9de', sun: '#fff8ee', ambient: '#d6e6f8' },
]

const parsed = KEYS.map((k) => ({
  e: k.e,
  top: new Color(k.top),
  horizon: new Color(k.horizon),
  bottom: new Color(k.bottom),
  sun: new Color(k.sun),
  ambient: new Color(k.ambient),
}))

export interface Atmosphere {
  top: Color
  horizon: Color
  bottom: Color
  sunColor: Color
  ambient: Color
  /** 0 = day, 1 = night */
  night: number
  sunIntensity: number
  moonIntensity: number
  ambientIntensity: number
}

export const atmosphere: Atmosphere = {
  top: new Color(),
  horizon: new Color(),
  bottom: new Color(),
  sunColor: new Color(),
  ambient: new Color(),
  night: 0,
  sunIntensity: 0,
  moonIntensity: 0,
  ambientIntensity: 1,
}

export function evaluateAtmosphere(sunElev: number, moonElev: number, out = atmosphere) {
  const e = clamp(sunElev, KEYS[0].e, 1)
  let i = 0
  while (i < parsed.length - 2 && e > parsed[i + 1].e) i++
  const a = parsed[i]
  const b = parsed[i + 1]
  const t = clamp((e - a.e) / (b.e - a.e), 0, 1)
  out.top.copy(a.top).lerp(b.top, t)
  out.horizon.copy(a.horizon).lerp(b.horizon, t)
  out.bottom.copy(a.bottom).lerp(b.bottom, t)
  out.sunColor.copy(a.sun).lerp(b.sun, t)
  out.ambient.copy(a.ambient).lerp(b.ambient, t)

  out.night = 1 - smoothstep(-0.12, 0.06, sunElev)
  out.sunIntensity = smoothstep(-0.04, 0.2, sunElev) * 2.7
  out.moonIntensity = smoothstep(0.0, 0.25, moonElev) * out.night * 0.55
  out.ambientIntensity = 0.45 + 0.75 * (1 - out.night)
  return out
}
