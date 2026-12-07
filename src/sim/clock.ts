/** Real seconds for one simulated day at ×1. */
export const DAY_SECONDS = 12 * 60

/**
 * Mutable simulation clock. Advanced every frame by SimDriver;
 * the Zustand store mirrors it at a low rate for the UI.
 */
export const clock = {
  hours: 14,
  dayOfYear: 165,
  timeScale: 1,
  paused: false,
  /** Seasons advance on their own (a year in a few minutes). */
  seasonAuto: false,
  daysPerSecond: 365 / 240,

  advance(dtSeconds: number) {
    if (this.paused) return
    this.hours += (dtSeconds * this.timeScale * 24) / DAY_SECONDS
    if (this.hours >= 24) this.hours -= 24
    if (this.hours < 0) this.hours += 24
  },
}
