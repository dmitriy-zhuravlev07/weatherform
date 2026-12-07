import { create } from 'zustand'
import { clock } from './clock'
import { notifyManual } from './override'

/**
 * UI-facing mirror of the simulation. The authoritative values live in the mutable
 * `clock`; SimDriver copies them here a few times per second, so UI subscribers
 * don't re-render every frame. Setters write through to the clock immediately.
 */
export interface SimState {
  /** Hours, 0..24 */
  hours: number
  /** 0..365 */
  dayOfYear: number
  /** Multiplier on base speed (×1 = 24 h in 12 min) */
  timeScale: number
  paused: boolean
  seasonAuto: boolean
  setSeasonAuto: (a: boolean) => void
  setHours: (h: number) => void
  setDayOfYear: (d: number) => void
  setTimeScale: (s: number) => void
  setPaused: (p: boolean) => void
}

export const useSim = create<SimState>()((set) => ({
  hours: clock.hours,
  dayOfYear: clock.dayOfYear,
  timeScale: clock.timeScale,
  paused: clock.paused,
  seasonAuto: clock.seasonAuto,
  setSeasonAuto: (seasonAuto) => {
    notifyManual('season')
    clock.seasonAuto = seasonAuto
    set({ seasonAuto })
  },
  setHours: (hours) => {
    notifyManual('time')
    clock.hours = ((hours % 24) + 24) % 24
    set({ hours: clock.hours })
  },
  setDayOfYear: (dayOfYear) => {
    notifyManual('season')
    clock.dayOfYear = ((dayOfYear % 365) + 365) % 365
    set({ dayOfYear: clock.dayOfYear })
  },
  setTimeScale: (timeScale) => {
    notifyManual('time')
    clock.timeScale = timeScale
    set({ timeScale })
  },
  setPaused: (paused) => {
    notifyManual('time')
    clock.paused = paused
    set({ paused })
  },
}))
