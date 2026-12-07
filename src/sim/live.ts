import { create } from 'zustand'
import { clamp } from '../utils/math'
import { clock, DAY_SECONDS } from './clock'
import { onManual } from './override'
import { useSim } from './store'
import { setSite } from './sun'
import { type WeatherSettings, weather } from './weather'
import { useWeather } from './weatherStore'

/**
 * Live mode: real weather, local time and season for a chosen place, from Open-Meteo
 * (free, no key). Refreshes every 15 minutes; any hand-made change hands control back.
 */

export interface Place {
  name: string
  /** Region / country line for display. */
  detail?: string
  lat: number
  lon: number
}

export interface LiveData {
  temperature: number
  code: number
  cloudCover: number
  windKmh: number
  /** Meteorological direction the wind comes FROM (0 = north). */
  windFrom: number
  precipitation: number
  humidity: number
  utcOffset: number
  fetchedAt: number
  /** Next hours, local time. */
  hourly: { hour: number; temperature: number; code: number }[]
}

type Status = 'off' | 'loading' | 'on' | 'error'

interface LiveState {
  status: Status
  place: Place | null
  data: LiveData | null
  error: string | null
  /** Set when a manual change ended live mode (for a short notice). */
  exited: { at: number; place: Place } | null
  start: (place: Place) => Promise<void>
  stop: () => void
  resume: () => void
  dismissExit: () => void
}

const REFRESH_MS = 15 * 60 * 1000
const RECENT_KEY = 'wf-recent-places'

export function loadRecent(): Place[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.slice(0, 4) : []
  } catch {
    return []
  }
}

function rememberPlace(p: Place) {
  if (p.name === 'My location') return
  const list = [p, ...loadRecent().filter((r) => r.name !== p.name || r.detail !== p.detail)].slice(0, 4)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    // Storage unavailable: recents just won't persist.
  }
}
const REAL_TIME = DAY_SECONDS / 86400
let timer: ReturnType<typeof setInterval> | null = null
let request = 0

/** WMO code → icon name in the UI icon set. */
export function wmoIcon(code: number, night = false) {
  if (code <= 1) return night ? 'moon' : 'sun'
  if (code === 2) return night ? 'cloudy' : 'partly'
  if (code === 3) return 'cloudy'
  if (code === 45 || code === 48) return 'fog'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  return 'rain'
}

export const WMO: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Dense drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Rain showers',
  82: 'Violent showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm, hail',
  99: 'Thunderstorm, hail',
}

async function fetchWeather(p: Place): Promise<LiveData> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(4)}&longitude=${p.lon.toFixed(4)}` +
    '&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation,relative_humidity_2m' +
    '&hourly=temperature_2m,weather_code&forecast_hours=14' +
    '&timezone=auto&wind_speed_unit=kmh'
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Weather service replied ${res.status}`)
  const j = await res.json()
  const c = j.current
  if (!c) throw new Error('No current weather for this place')
  const h = j.hourly ?? { time: [], temperature_2m: [], weather_code: [] }
  const hourly = (h.time as string[]).map((t, i) => ({
    hour: Number(t.slice(11, 13)),
    temperature: h.temperature_2m[i] as number,
    code: h.weather_code[i] as number,
  }))
  return {
    hourly,
    temperature: c.temperature_2m,
    code: c.weather_code,
    cloudCover: c.cloud_cover,
    windKmh: c.wind_speed_10m,
    windFrom: c.wind_direction_10m,
    precipitation: c.precipitation,
    humidity: c.relative_humidity_2m,
    utcOffset: j.utc_offset_seconds ?? 0,
    fetchedAt: Date.now(),
  }
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim()
  if (q.length < 2) return []
  // The geocoder only does exact matches below 3 letters, so wait for the third one.
  if (q.length < 3) return []
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=12&language=en&format=json`, { signal })
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const j = await res.json()
  return (j.results ?? []).map((r: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }))
}

/** WMO weather code + measurements → the island's weather model. */
export function mapWeather(d: LiveData): Partial<WeatherSettings> {
  const c = d.code
  let rainShare = 0
  let stormShare = 0
  let precipitation = 0.6
  let stormActivity = 0.4
  let fog = 0
  if (c === 45 || c === 48) fog = 0.85
  else if (c >= 51 && c <= 57) {
    rainShare = 0.6
    precipitation = 0.3
  } else if (c >= 61 && c <= 67) {
    rainShare = 0.85
    precipitation = c === 65 || c === 67 ? 1 : c === 63 ? 0.75 : 0.5
  } else if (c >= 71 && c <= 77) {
    rainShare = 0.85
    precipitation = c === 75 ? 1 : c === 73 ? 0.75 : 0.45
  } else if (c >= 80 && c <= 82) {
    rainShare = 0.7
    precipitation = [0.55, 0.8, 1][c - 80]
  } else if (c === 85 || c === 86) {
    rainShare = 0.7
    precipitation = c === 86 ? 0.95 : 0.6
  } else if (c >= 95) {
    rainShare = 0.3
    stormShare = 0.7
    precipitation = 0.9
    stormActivity = c === 95 ? 0.5 : 0.8
  }
  if (!fog && d.humidity >= 97) fog = 0.25
  const wet = rainShare + stormShare > 0
  let coverage = d.cloudCover / 100
  if (wet) coverage = Math.max(coverage, 0.75)
  if (c === 0) coverage = Math.min(coverage, 0.1)
  return {
    coverage,
    rainShare,
    stormShare,
    precipitation,
    stormActivity,
    fog,
    wind: clamp(d.windKmh / 62, 0, 1),
    // Model angle: 0 = toward east, 90 = toward south. Wind blows TO from + 180.
    windDir: (d.windFrom + 90) % 360,
    heat: d.temperature >= 28 ? clamp((d.temperature - 27) / 9, 0, 1) : 0,
  }
}

/** Local date/time at the place → clock hours and season day (flipped for the southern hemisphere). */
function syncClock(p: Place, d: LiveData) {
  const local = new Date(Date.now() + d.utcOffset * 1000)
  const hours = local.getUTCHours() + local.getUTCMinutes() / 60 + local.getUTCSeconds() / 3600
  const y = local.getUTCFullYear()
  let day = (Date.UTC(y, local.getUTCMonth(), local.getUTCDate()) - Date.UTC(y, 0, 1)) / 86400000 + hours / 24
  if (p.lat < 0) day = (day + 182.5) % 365
  // Solar time = clock time + (longitude / 15 − UTC offset in hours).
  setSite(p.lat, p.lon / 15 - d.utcOffset / 3600)
  Object.assign(clock, { hours, dayOfYear: day % 365, timeScale: REAL_TIME, paused: false, seasonAuto: false })
  useSim.setState({ hours: clock.hours, dayOfYear: clock.dayOfYear, timeScale: REAL_TIME, paused: false, seasonAuto: false })
}

function apply(p: Place, d: LiveData) {
  weather.applyLive(mapWeather(d), d.temperature)
  useWeather.setState({ preset: null, settings: { ...weather.target } })
  syncClock(p, d)
}

function clearTimer() {
  if (timer) clearInterval(timer)
  timer = null
}

/** Hand control back: island latitude, normal speed, seasonal temperature. */
function release() {
  clearTimer()
  request++
  setSite(null)
  weather.absTemp = null
  if (clock.timeScale === REAL_TIME) {
    clock.timeScale = 1
    useSim.setState({ timeScale: 1 })
  }
}

export const useLive = create<LiveState>()((set, get) => ({
  status: 'off',
  place: null,
  data: null,
  error: null,
  exited: null,

  start: async (place) => {
    clearTimer()
    const id = ++request
    set({ status: 'loading', place, error: null, exited: null })
    try {
      const data = await fetchWeather(place)
      if (id !== request) return
      apply(place, data)
      rememberPlace(place)
      set({ status: 'on', data })
      timer = setInterval(async () => {
        const rid = request
        try {
          const fresh = await fetchWeather(place)
          if (rid !== request || get().status !== 'on') return
          apply(place, fresh)
          set({ data: fresh })
        } catch {
          // Keep the last reading; try again next round.
        }
      }, REFRESH_MS)
    } catch (e) {
      if (id !== request) return
      release()
      set({ status: 'error', error: e instanceof Error ? e.message : 'Could not reach the weather service' })
    }
  },

  stop: () => {
    release()
    set({ status: 'off', data: null, error: null })
  },

  resume: () => {
    const p = get().exited?.place ?? get().place
    if (p) get().start(p)
  },

  dismissExit: () => set({ exited: null }),
}))

// Any manual change while live → step aside and say so.
onManual(() => {
  const s = useLive.getState()
  if (s.status !== 'on' && s.status !== 'loading') return
  const place = s.place
  release()
  useLive.setState({ status: 'off', data: null, exited: place ? { at: Date.now(), place } : null })
})

/** Browser geolocation → a Place (the browser asks the user for permission). */
export function locateMe(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available in this browser'))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ name: 'My location', detail: `${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°`, lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(new Error(err.code === err.PERMISSION_DENIED ? 'Location permission was denied' : 'Could not get your location')),
      { timeout: 10000, maximumAge: 600000 },
    )
  })
}
