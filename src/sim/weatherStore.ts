import { create } from 'zustand'
import { notifyManual } from './override'
import { type CloudKind, type PresetName, type WeatherSettings, weather } from './weather'

export type Tool = 'orbit' | 'cloud' | 'rain' | 'lightning' | 'wind' | 'fog' | 'clear'

export interface Stroke {
  /** Screen-space points of the current wind stroke. */
  points: [number, number][]
  mode: 'path' | 'gust'
}

export interface ToolOptions {
  windMode: 'path' | 'gust'
  /** 0..1 */
  windStrength: number
  /** Fog brush radius in world units. */
  fogSize: number
  cloudKind: CloudKind
}

interface WeatherUI {
  tool: Tool
  preset: PresetName | null
  /** Mirror of weather.target for UI controls. */
  settings: WeatherSettings
  options: ToolOptions
  stroke: Stroke | null
  setStroke: (s: Stroke | null) => void
  setTool: (t: Tool) => void
  setOptions: (o: Partial<ToolOptions>) => void
  applyPreset: (p: PresetName) => void
  set: (patch: Partial<WeatherSettings>) => void
  clearAll: () => void
}

export const useWeather = create<WeatherUI>()((set) => ({
  tool: 'orbit',
  preset: null,
  settings: { ...weather.target },
  options: { windMode: 'path', windStrength: 0.7, fogSize: 1.5, cloudKind: 'fair' },
  stroke: null,
  setStroke: (stroke) => set({ stroke }),
  setTool: (tool) => set({ tool }),
  setOptions: (o) => set((s) => ({ options: { ...s.options, ...o } })),
  applyPreset: (preset) => {
    notifyManual('preset')
    weather.applyPreset(preset)
    set({ preset, settings: { ...weather.target } })
  },
  set: (patch) => {
    notifyManual('weather')
    Object.assign(weather.target, patch)
    set({ preset: null, settings: { ...weather.target } })
  },
  clearAll: () => {
    notifyManual('clear')
    weather.reset()
    set({ preset: null, settings: { ...weather.target } })
  },
}))
