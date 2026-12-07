import { clamp, smoothstep } from '../utils/math'
import { env } from './env'

export type SeasonName = 'Winter' | 'Spring' | 'Summer' | 'Autumn'

/** Mid-points of the seasons (day of year, northern hemisphere). */
const CENTERS: [SeasonName, number][] = [
  ['Winter', 15],
  ['Spring', 106],
  ['Summer', 197],
  ['Autumn', 288],
]

export interface SeasonState {
  /** Weights spring, summer, autumn, winter (sum ≈ 1). */
  spring: number
  summer: number
  autumn: number
  winter: number
  /** 0..1 how many leaves deciduous trees have lost. */
  leafLoss: number
  /** 0..1 autumn foliage coloring. */
  autumnColor: number
  /** 0..1 spring blossom. */
  blossom: number
  /** 0..1 meadow flowers in bloom. */
  flowers: number
  name: SeasonName
}

export const season: SeasonState = {
  spring: 0,
  summer: 1,
  autumn: 0,
  winter: 0,
  leafLoss: 0,
  autumnColor: 0,
  blossom: 0,
  flowers: 1,
  name: 'Summer',
}

const wrap = (d: number) => ((d % 365) + 365) % 365
/** Signed shortest distance in days on the year circle. */
const dd = (a: number, b: number) => ((a - b + 547.5) % 365) - 182.5

/** Calendar (meteorological) seasons: Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn. */
export function seasonName(day: number): SeasonName {
  const d = wrap(day)
  if (d < 59 || d >= 334) return 'Winter'
  if (d < 151) return 'Spring'
  if (d < 243) return 'Summer'
  return 'Autumn'
}

/** Seasonal base temperature (°C) plus a day/night swing. */
export function baseTemperature(day: number, hours: number) {
  const seasonal = 8 - 14 * Math.cos((2 * Math.PI * (wrap(day) - 20)) / 365)
  const diurnal = 3.5 * Math.sin((2 * Math.PI * (hours - 9)) / 24)
  return seasonal + diurnal
}

export function evaluateSeason(day: number) {
  const d = wrap(day)
  const w = CENTERS.map(([, c]) => Math.max(0, Math.cos((dd(d, c) / 182.5) * Math.PI) ** 3))
  const sum = w.reduce((a, b) => a + b, 0) || 1
  season.winter = w[0] / sum
  season.spring = w[1] / sum
  season.summer = w[2] / sum
  season.autumn = w[3] / sum
  season.name = seasonName(d)

  // Deciduous cycle: leaves turn from mid-Sept, drop through November, bud in April.
  season.autumnColor = smoothstep(250, 290, d) * (1 - smoothstep(330, 345, d))
  season.leafLoss = d >= 200 ? smoothstep(295, 330, d) : 1 - smoothstep(85, 118, d)
  season.blossom = smoothstep(95, 108, d) * (1 - smoothstep(122, 136, d))
  season.flowers = smoothstep(100, 135, d) * (1 - smoothstep(255, 285, d))

  env.uSeasonW.value.set(season.spring, season.summer, season.autumn, season.winter)
  env.uLeafLoss.value = season.leafLoss
  env.uAutumn.value = season.autumnColor
  env.uBlossom.value = season.blossom
  env.uFlowers.value = clamp(season.flowers, 0, 1)
  return season
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]

export function formatDate(day: number) {
  const d = Math.floor(wrap(day))
  let m = 11
  while (m > 0 && MONTH_START[m] > d) m--
  return `${MONTHS[m]} ${d - MONTH_START[m] + 1}`
}
