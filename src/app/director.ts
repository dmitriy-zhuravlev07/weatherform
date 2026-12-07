import { create } from 'zustand'

export interface ViewSpec {
  label: string
  target: [number, number, number]
  /** Degrees around Y from +Z (south), clockwise toward +X (east). */
  az: number
  /** Degrees from straight up. */
  polar: number
  dist: number
}

/** Camera bookmarks around the island. */
export const VIEWS: Record<string, ViewSpec> = {
  overview: { label: 'Overview', target: [0, 0.2, 0], az: 42, polar: 69, dist: 27.5 },
  village: { label: 'Village', target: [-3.1, 0.9, 2.1], az: -32, polar: 62, dist: 10.5 },
  lake: { label: 'Lake', target: [1.7, 0.45, 1.9], az: 18, polar: 57, dist: 11.5 },
  waterfall: { label: 'Waterfall', target: [6.6, -1.2, 4.4], az: 100, polar: 72, dist: 15 },
  // From behind the summit, looking down over the valley.
  peak: { label: 'Peak', target: [0.3, 0.6, 1.2], az: 192, polar: 47, dist: 15.5 },
}

export type Phase = 'boot' | 'intro' | 'ready'

interface DirectorState {
  phase: Phase
  /** Bookmark the camera is flying to / sitting at (cleared when the user moves it). */
  view: string | null
  /** Bumped on every fly request so the same view can be re-requested. */
  request: number
  /** Idle auto-tour running. */
  touring: boolean
  setPhase: (p: Phase) => void
  fly: (view: string) => void
  setView: (view: string | null) => void
  setTouring: (t: boolean) => void
}

export const useDirector = create<DirectorState>()((set) => ({
  phase: 'boot',
  view: 'overview',
  request: 0,
  touring: false,
  setPhase: (phase) => set({ phase }),
  fly: (view) => set((s) => ({ view, request: s.request + 1 })),
  setView: (view) => set({ view }),
  setTouring: (touring) => set({ touring }),
}))
