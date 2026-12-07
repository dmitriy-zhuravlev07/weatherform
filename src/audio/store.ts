import { create } from 'zustand'
import { getSoundscape } from './engine'

interface AudioState {
  on: boolean
  volume: number
  toggle: () => void
  setVolume: (v: number) => void
}

const VOLUME_KEY = 'wf-volume'
const readVolume = () => {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY))
    return Number.isFinite(v) && v > 0 ? Math.min(1, v) : 0.8
  } catch {
    return 0.8
  }
}

/** Sound is off by default; the first toggle (a user gesture) creates the audio context. */
export const useAudio = create<AudioState>()((set, get) => ({
  on: false,
  volume: readVolume(),
  toggle: () => {
    const on = !get().on
    const s = getSoundscape()
    s.setVolume(get().volume)
    s.setEnabled(on)
    set({ on })
  },
  setVolume: (volume) => {
    getSoundscape().setVolume(volume)
    try {
      localStorage.setItem(VOLUME_KEY, String(volume))
    } catch {
      // Storage may be unavailable (private mode); volume just won't persist.
    }
    set({ volume })
  },
}))
