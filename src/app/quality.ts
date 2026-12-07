import { create } from 'zustand'

export type QualityLevel = 'low' | 'medium' | 'high'
export type QualityMode = 'auto' | QualityLevel

export interface QualityProfile {
  /** Max device pixel ratio. */
  dpr: number
  shadowSize: number
  softShadows: boolean
  ao: false | 'performance' | 'medium' | 'high'
  multisampling: number
  bloom: boolean
}

export const PROFILES: Record<QualityLevel, QualityProfile> = {
  low: { dpr: 1, shadowSize: 1024, softShadows: false, ao: false, multisampling: 0, bloom: true },
  medium: { dpr: 1.5, shadowSize: 2048, softShadows: true, ao: 'performance', multisampling: 2, bloom: true },
  high: { dpr: 2, shadowSize: 4096, softShadows: true, ao: 'medium', multisampling: 4, bloom: true },
}

interface Settings {
  mode: QualityMode
  /** Level actually in use (auto picks it from measured frame rate). */
  level: QualityLevel
  /** Diorama tilt-shift focus. */
  miniature: boolean
  /** Slow camera tour after a while without input. */
  idleTour: boolean
  setMode: (m: QualityMode) => void
  setAutoLevel: (l: QualityLevel) => void
  setMiniature: (v: boolean) => void
  setIdleTour: (v: boolean) => void
}

const KEY = 'wf-settings'
function load(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
function persist(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ mode: s.mode, miniature: s.miniature, idleTour: s.idleTour }))
  } catch {
    // Storage unavailable: settings just won't persist.
  }
}

const saved = load()

/** Phones and tablets start one step down; auto quality climbs back up if there's headroom. */
function autoStart(): QualityLevel {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  return coarse ? 'medium' : 'high'
}
const startMode = (saved.mode as QualityMode) ?? 'auto'

export const useQuality = create<Settings>()((set, get) => ({
  mode: startMode,
  level: startMode === 'auto' ? autoStart() : startMode,
  miniature: saved.miniature ?? true,
  idleTour: saved.idleTour ?? true,
  setMode: (mode) => {
    set({ mode, level: mode === 'auto' ? get().level : mode })
    persist(get())
  },
  setAutoLevel: (level) => {
    if (get().mode === 'auto' && level !== get().level) set({ level })
  },
  setMiniature: (miniature) => {
    set({ miniature })
    persist(get())
  },
  setIdleTour: (idleTour) => {
    set({ idleTour })
    persist(get())
  },
}))

export const STEP: QualityLevel[] = ['low', 'medium', 'high']
