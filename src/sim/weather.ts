import { Vector3 } from 'three'
import { clamp, mulberry32, smoothstep } from '../utils/math'
import { MAX_CLOUDS, env } from './env'

export type CloudKind = 'fair' | 'rain' | 'storm'

export interface Puff {
  ox: number
  oy: number
  oz: number
  r: number
  phase: number
}

export interface Cloud {
  id: number
  x: number
  z: number
  y: number
  size: number
  kind: CloudKind
  /** Current (smoothed) darkness 0..1 and precipitation 0..1. */
  dark: number
  precip: number
  /** Fade in/out 0..1. */
  appear: number
  dying: boolean
  /** Spawned by the coverage system (vs placed by the user). */
  auto: boolean
  puffs: Puff[]
  nextStrike: number
  /** Water left to rain out (1 = full). Empty rain clouds turn fair. */
  water: number
  /** Inner lightning glow 0..1 (storm flicker). */
  glow: number
  /** Dry thunderstorm (no rain) until this sim time — lets lightning fires take hold. */
  dryUntil: number
  /** Extra velocity from gusts. */
  vx: number
  vz: number
}

export interface FogBank {
  x: number
  z: number
  r: number
  /** 0..1 fade */
  appear: number
  age: number
  life: number
  seed: number
  /** Spawned by the global Fog setting (not painted): kept topped up, retired when fog drops. */
  auto?: boolean
}

export interface Fire {
  x: number
  y: number
  z: number
  /** 0..1, dies at 0 */
  strength: number
  age: number
  /** Visual scale (a house burns bigger than a shrub). */
  size: number
}

export interface Strike {
  from: Vector3
  to: Vector3
  time: number
}

export interface WindTrail {
  pts: { x: number; z: number }[]
  /** 0..1 strength, decays */
  strength: number
  /** Strength the trail had when released (decay starts from here). */
  peak: number
  /** Still being drawn: holds full strength and grows with the pointer. */
  live?: boolean
  /** Arc length trimmed off the tail so far (keeps streak positions stable). */
  offset: number
  age: number
}

export interface WeatherSettings {
  /** °C added to the seasonal/diurnal base temperature. */
  tempOffset: number
  /** 0..1 intensity of rain & snow. */
  precipitation: number
  /** 0..1 how often thunderheads strike. */
  stormActivity: number
  /** 0..1 */
  wind: number
  /** Degrees, direction the wind blows toward (0 = +X / east). */
  windDir: number
  /** 0..1 */
  fog: number
  /** 0..1 scorching sun */
  heat: number
  /** 0..1 how many drifting clouds the sky keeps */
  coverage: number
  /** Share of auto clouds that are rain / storm clouds. */
  rainShare: number
  stormShare: number
}

export type PresetName = 'clear' | 'cloudy' | 'windy' | 'rain' | 'storm' | 'snow' | 'fog' | 'heat'

/** °C the Sun heat setting adds to the air at 100% (so a heatwave really melts snow and ice). */
export const HEAT_WARMTH = 16

type Preset = Partial<WeatherSettings> & { /** Absolute target temperature, overrides tempOffset. */ absTemp?: number }

export const PRESETS: Record<PresetName, Preset> = {
  clear: { coverage: 0.12, rainShare: 0, stormShare: 0, wind: 0.2, fog: 0, heat: 0.15, tempOffset: 1 },
  cloudy: { coverage: 0.7, rainShare: 0, stormShare: 0, wind: 0.35, fog: 0.05, heat: 0, tempOffset: -2 },
  windy: { coverage: 0.45, rainShare: 0, stormShare: 0, wind: 0.95, fog: 0, heat: 0, tempOffset: -3 },
  rain: { coverage: 0.85, rainShare: 0.7, stormShare: 0, wind: 0.45, fog: 0.2, heat: 0, tempOffset: -3, precipitation: 0.75 },
  storm: { coverage: 1, rainShare: 0.4, stormShare: 0.6, wind: 0.85, fog: 0.15, heat: 0, tempOffset: -2, precipitation: 0.9, stormActivity: 0.6 },
  snow: { coverage: 0.85, rainShare: 0.8, stormShare: 0, wind: 0.3, fog: 0.25, heat: 0, absTemp: -6, precipitation: 0.75 },
  fog: { coverage: 0.25, rainShare: 0, stormShare: 0, wind: 0.05, fog: 0.85, heat: 0, tempOffset: -2 },
  heat: { coverage: 0, rainShare: 0, stormShare: 0, wind: 0.1, fog: 0, heat: 1, absTemp: 34 },
}

export const DEFAULTS: WeatherSettings = {
  tempOffset: 0,
  precipitation: 0.75,
  stormActivity: 0.5,
  wind: 0.2,
  windDir: 20,
  fog: 0,
  heat: 0.15,
  coverage: 0.3,
  rainShare: 0,
  stormShare: 0,
}

const KIND_DARK: Record<CloudKind, number> = { fair: 0, rain: 0.55, storm: 0.88 }
const KIND_PRECIP: Record<CloudKind, number> = { fair: 0, rain: 0.85, storm: 1 }

/** Clouds live inside this radius; drifting past it they fade out. */
export const CLOUD_BOUNDS = 16
export const CLOUD_ALTITUDE = 6.7

const rand = mulberry32(90210)
let nextId = 1

function makePuffs(kind: CloudKind, size: number): Puff[] {
  const n = kind === 'storm' ? 11 : kind === 'rain' ? 9 : 6 + Math.floor(rand() * 3)
  const puffs: Puff[] = []
  // A broad flat-bottomed base ring around a big central puff…
  for (let i = 0; i < n; i++) {
    const main = i === 0
    const a = (i / n) * Math.PI * 2 + rand() * 0.6
    const d = main ? 0 : (0.45 + rand() * 0.35) * size
    const r = (main ? 0.95 : 0.55 + rand() * 0.3) * size
    const oy = main ? 0.15 * size : (rand() - 0.4) * 0.22 * size
    puffs.push({ ox: Math.cos(a) * d * 1.35, oy, oz: Math.sin(a) * d * 0.95, r, phase: rand() * 6.28 })
  }
  // …and a towering anvil for thunderheads.
  if (kind === 'storm') {
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2
      puffs.push({ ox: Math.cos(a) * 0.25 * size, oy: (0.55 + i * 0.32) * size, oz: Math.sin(a) * 0.2 * size, r: (0.7 - i * 0.08) * size, phase: rand() * 6.28 })
    }
  }
  return puffs
}

/**
 * Mutable weather simulation. Settings are smoothed toward `target`;
 * clouds are discrete entities that drift with the wind.
 */
export const weather = {
  target: { ...DEFAULTS } as WeatherSettings,
  current: { ...DEFAULTS } as WeatherSettings,
  /** Actual air temperature (°C) = seasonal base + offset + sun heat. */
  temperature: 18,
  /** Seasonal + diurnal base, set each frame by the sim driver. */
  baseTemp: 18,
  /** Pinned real air temperature (live mode); overrides the seasonal base while set. */
  absTemp: null as number | null,
  trails: [] as WindTrail[],
  /** Seconds left of the fast thaw after "clear everything". */
  clearing: 0,
  clouds: [] as Cloud[],
  strikes: [] as Strike[],
  /** Listeners notified on each lightning strike (e.g. thunder audio later). */
  onStrike: new Set<(s: Strike) => void>(),
  fogBanks: [] as FogBank[],
  fires: [] as Fire[],
  /** Ground scorch marks waiting to be painted into the accumulation map. */
  scorches: [] as { x: number; z: number }[],
  /** Active gust (from the wind tool): strength decays, direction in radians. */
  gust: { strength: 0, angle: 0 },
  /** Lake ice 0..1 */
  ice: 0,
  overcast: 0,
  /** Overcast weighted by how dark the clouds are (storms). */
  gloom: 0,
  time: 0,

  addCloud(x: number, z: number, kind: CloudKind = 'fair', opts: { size?: number; auto?: boolean } = {}) {
    if (this.clouds.filter((c) => !c.dying).length >= MAX_CLOUDS) {
      // Make room: fade the oldest auto cloud, else the oldest one.
      const victim = this.clouds.find((c) => c.auto && !c.dying) ?? this.clouds.find((c) => !c.dying)
      if (victim) this.removeNow(victim)
    }
    const size = opts.size ?? (kind === 'fair' ? 0.85 + rand() * 0.4 : kind === 'rain' ? 1.15 + rand() * 0.3 : 1.35 + rand() * 0.3)
    const c: Cloud = {
      id: nextId++,
      x,
      z,
      y: CLOUD_ALTITUDE + rand() * 0.9 + (kind === 'fair' ? 0.4 : 0),
      size,
      kind,
      dark: 0,
      precip: 0,
      appear: 0,
      dying: false,
      auto: opts.auto ?? false,
      puffs: makePuffs(kind, 1),
      nextStrike: 1 + rand() * 3,
      water: 1,
      glow: 0,
      dryUntil: 0,
      vx: 0,
      vz: 0,
    }
    this.clouds.push(c)
    return c
  },

  /** Instantly frees a slot (used when over capacity). */
  removeNow(c: Cloud) {
    this.clouds.splice(this.clouds.indexOf(c), 1)
  },

  setKind(c: Cloud, kind: CloudKind) {
    if (c.kind === kind) return
    c.kind = kind
    c.puffs = makePuffs(kind, 1)
    c.water = 1
    if (kind !== 'fair') c.size = Math.max(c.size, kind === 'storm' ? 1.35 : 1.15)
    c.auto = false
  },

  dissipate(c: Cloud) {
    c.dying = true
  },

  clearAll() {
    for (const c of this.clouds) c.dying = true
  },

  strike(tx: number, ty: number, tz: number, from?: Cloud) {
    let src = from
    if (!src) {
      let best = Infinity
      for (const c of this.clouds) {
        if (c.dying || c.kind !== 'storm') continue
        const d = Math.hypot(c.x - tx, c.z - tz)
        if (d < 4.5 && d < best) {
          best = d
          src = c
        }
      }
    }
    if (!src) {
      src = this.addCloud(tx, tz, 'storm')
      src.appear = 0.6
      src.dryUntil = this.time + 15
    }
    const s: Strike = {
      from: new Vector3(src.x + (rand() - 0.5) * src.size * 0.6, src.y - src.size * 0.25, src.z + (rand() - 0.5) * src.size * 0.6),
      to: new Vector3(tx, ty, tz),
      time: this.time,
    }
    this.strikes.push(s)
    src.glow = 1
    env.uFlash.value = 1
    this.onStrike.forEach((f) => f(s))
  },

  /** Wind tool: a gust toward (dx, dz) that also sets the prevailing wind. strength 0..1 */
  blow(dx: number, dz: number, strength: number) {
    const angle = Math.atan2(dz, dx)
    this.gust = { strength: Math.max(this.gust.strength, 0.4 + strength * 0.6), angle }
    this.target.windDir = ((angle * 180) / Math.PI + 360) % 360
    this.target.wind = Math.max(0.12, strength * 0.85)
    // Shove the clouds.
    const push = 1.5 + strength * 3
    for (const c of this.clouds) {
      c.vx += Math.cos(angle) * push
      c.vz += Math.sin(angle) * push
    }
  },

  addFog(x: number, z: number, r = 1.6, auto = false) {
    if (this.fogBanks.length >= 28) {
      // Make room: prefer dropping an automatic bank over one the user painted.
      const i = this.fogBanks.findIndex((f) => f.auto)
      this.fogBanks.splice(i >= 0 ? i : 0, 1)
    }
    this.fogBanks.push({ x, z, r, appear: 0, age: 0, life: 50 + rand() * 30, seed: rand() * 100, auto })
  },

  /** Seconds until the next automatic fog bank may spawn. */
  fogSpawn: 0,

  ignite(x: number, y: number, z: number, size = 1) {
    if (this.fires.some((f) => Math.hypot(f.x - x, f.z - z) < 0.6)) return
    if (this.fires.length >= 4) this.fires.shift()
    this.fires.push({ x, y, z, strength: 1, age: 0, size })
  },

  /** Clear everything: clouds, fog, fires, gusts; calm mild weather; wet/snow/ice fade fast. */
  reset() {
    this.absTemp = null
    for (const c of this.clouds) c.dying = true
    for (const f of this.fogBanks) f.age = f.life * 10
    this.fires.length = 0
    // Zero strength first: wind streaks hold references to their trail and fade with it.
    for (const t of this.trails) t.strength = 0
    this.trails.length = 0
    this.gust.strength = 0
    Object.assign(this.target, { ...DEFAULTS, coverage: 0, windDir: this.target.windDir, wind: 0.12 })
    this.clearing = 3
  },

  /** Wind brush: a stroke the wind follows for a few seconds. */
  addTrail(pts: { x: number; z: number }[], strength = 1, live = false): WindTrail | null {
    if (pts.length < 2) return null
    if (this.trails.length >= 6) {
      const old = this.trails.shift()!
      old.strength = 0
    }
    const t: WindTrail = { pts, strength, peak: strength, age: 0, live, offset: 0 }
    this.trails.push(t)
    this.steerToTrail(t)
    return t
  },

  /** The prevailing wind leans toward a trail's overall direction. */
  steerToTrail(t: WindTrail) {
    const pts = t.pts
    // The prevailing wind leans toward the stroke's overall direction.
    const a = pts[0]
    const b = pts[pts.length - 1]
    const ang = Math.atan2(b.z - a.z, b.x - a.x)
    this.target.windDir = ((ang * 180) / Math.PI + 360) % 360
    this.target.wind = Math.max(this.target.wind, 0.35)
  },

  /** Extend a live trail to the pointer; the tail is trimmed so it stays a moving ribbon. */
  extendTrail(t: WindTrail, x: number, z: number, maxLen = 9) {
    t.pts.push({ x, z })
    let L = 0
    for (let i = 0; i < t.pts.length - 1; i++) L += Math.hypot(t.pts[i + 1].x - t.pts[i].x, t.pts[i + 1].z - t.pts[i].z)
    while (L > maxLen && t.pts.length > 2) {
      const d = Math.hypot(t.pts[1].x - t.pts[0].x, t.pts[1].z - t.pts[0].z)
      t.pts.shift()
      L -= d
      t.offset += d
    }
    this.steerToTrail(t)
  },

  /** Stop drawing a live trail: it starts fading from its current strength. */
  releaseTrail(t: WindTrail) {
    t.live = false
    t.peak = t.strength
    t.age = 0
  },

  /** Local wind from brush trails at a point: [vx, vz] (≈ 0..1.5). */
  flowAt(x: number, z: number, out: [number, number] = [0, 0]) {
    out[0] = 0
    out[1] = 0
    for (const t of this.trails) {
      let best = Infinity
      let tx = 0
      let tz = 0
      for (let i = 0; i < t.pts.length - 1; i++) {
        const p = t.pts[i]
        const q = t.pts[i + 1]
        const dx = q.x - p.x
        const dz = q.z - p.z
        const l2 = dx * dx + dz * dz || 1e-6
        const u = clamp(((x - p.x) * dx + (z - p.z) * dz) / l2, 0, 1)
        const d = Math.hypot(x - (p.x + dx * u), z - (p.z + dz * u))
        if (d < best) {
          best = d
          const l = Math.sqrt(l2)
          tx = dx / l
          tz = dz / l
        }
      }
      const k = t.strength * (1 - smoothstep(0.4, 1.8, best))
      out[0] += tx * k * 1.4
      out[1] += tz * k * 1.4
    }
    return out
  },

  /** Precipitation 0..1 falling at a point right now. */
  precipAt(x: number, z: number) {
    let p = 0
    for (const c of this.clouds) {
      const d = Math.hypot(x - c.x, z - c.z)
      const r = c.size * 1.45
      p = Math.max(p, c.precip * c.appear * (1 - smoothstep(r * 0.45, r * 0.95, d)))
    }
    return p
  },

  applyPreset(name: PresetName) {
    const { absTemp, ...rest } = PRESETS[name]
    Object.assign(this.target, { precipitation: DEFAULTS.precipitation, stormActivity: DEFAULTS.stormActivity, tempOffset: 0 }, rest)
    if (absTemp !== undefined) this.target.tempOffset = absTemp - this.baseTemp - this.target.heat * HEAT_WARMTH
    this.absTemp = null
    this.fitSky()
  },

  /** Live weather: set the whole sky at once and pin the real temperature. */
  applyLive(patch: Partial<WeatherSettings>, temperature: number) {
    Object.assign(this.target, patch)
    this.absTemp = temperature
    this.fitSky()
  },

  /** Re-type existing clouds and top up / thin out the sky to match the target settings. */
  fitSky() {
    const t = this.target
    // Re-type existing clouds to match the new sky.
    for (const c of this.clouds) {
      if (c.dying) continue
      const r = rand()
      this.setKind(c, r < t.stormShare ? 'storm' : r < t.stormShare + t.rainShare ? 'rain' : 'fair')
      c.auto = true
    }
    // Fill the sky right away instead of waiting for drift-in.
    const want = Math.round(t.coverage * 10)
    const alive = this.clouds.filter((c) => !c.dying)
    for (let i = alive.length; i < want; i++) this.spawnAuto(true)
    if (alive.length > want) alive.slice(want).forEach((c) => (c.dying = true))
  },

  spawnAuto(anywhere: boolean) {
    const t = this.target
    const r = rand()
    const kind: CloudKind = r < t.stormShare ? 'storm' : r < t.stormShare + t.rainShare ? 'rain' : 'fair'
    const a = (this.current.windDir * Math.PI) / 180
    let x: number
    let z: number
    if (anywhere) {
      const ang = rand() * Math.PI * 2
      const d = Math.sqrt(rand()) * 8.5
      x = Math.cos(ang) * d
      z = Math.sin(ang) * d
    } else {
      // Upwind edge, random lateral offset.
      const lat = (rand() - 0.5) * 22
      x = -Math.cos(a) * (CLOUD_BOUNDS - 1) - Math.sin(a) * lat
      z = -Math.sin(a) * (CLOUD_BOUNDS - 1) + Math.cos(a) * lat
    }
    this.addCloud(x, z, kind, { auto: true })
  },

  update(dt: number, sunUp: number, baseTemp: number) {
    this.time += dt
    this.baseTemp = baseTemp
    if (this.absTemp !== null) this.target.tempOffset = this.absTemp - baseTemp - this.target.heat * HEAT_WARMTH
    const cur = this.current
    const tgt = this.target
    const k = 1 - Math.exp(-dt * 0.8)
    cur.tempOffset += (tgt.tempOffset - cur.tempOffset) * k
    cur.precipitation += (tgt.precipitation - cur.precipitation) * k
    cur.stormActivity = tgt.stormActivity
    this.temperature = baseTemp + cur.tempOffset + cur.heat * HEAT_WARMTH
    this.clearing = Math.max(0, this.clearing - dt)
    cur.wind += (tgt.wind - cur.wind) * k
    cur.fog += (tgt.fog - cur.fog) * (this.clearing > 0 ? 1 - Math.exp(-dt * 3) : k)
    cur.heat += (tgt.heat - cur.heat) * k
    cur.coverage = tgt.coverage
    cur.rainShare = tgt.rainShare
    cur.stormShare = tgt.stormShare
    let dd = tgt.windDir - cur.windDir
    dd = ((dd + 540) % 360) - 180
    cur.windDir += dd * k

    // Storms whip up the wind a little on their own.
    const storminess = this.clouds.reduce((m, c) => Math.max(m, c.kind === 'storm' ? c.appear : 0), 0)
    const g = this.gust
    g.strength = Math.max(0, g.strength - dt * 0.22)
    const wind = clamp(Math.max(cur.wind, storminess * 0.6, g.strength), 0, 1)
    // While a gust blows, the wind direction snaps toward it.
    if (g.strength > 0.05) {
      let gd = (g.angle * 180) / Math.PI - cur.windDir
      gd = ((gd + 540) % 360) - 180
      cur.windDir += gd * (1 - Math.exp(-dt * 4))
    }
    const a = (cur.windDir * Math.PI) / 180
    env.uWindDir.value.set(Math.cos(a), 0, Math.sin(a))
    env.uWindStrength.value = wind
    const drift = 0.06 + wind * 0.9

    // Brush trails fade out.
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i]
      if (t.live) continue
      t.age += dt
      t.strength = Math.max(0, t.peak * (1 - t.age / 7))
      if (t.strength <= 0) this.trails.splice(i, 1)
    }
    const flow: [number, number] = [0, 0]

    // Cloud lifecycle.
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i]
      this.flowAt(c.x, c.z, flow)
      c.vx += flow[0] * dt * 2.5
      c.vz += flow[1] * dt * 2.5
      c.x += (Math.cos(a) * drift + c.vx) * dt
      c.z += (Math.sin(a) * drift + c.vz) * dt
      const damp = Math.exp(-dt * 0.9)
      c.vx *= damp
      c.vz *= damp
      // Rain clouds run dry; a heatwave burns fair clouds away.
      if (c.kind !== 'fair' && c.precip > 0.3) {
        c.water -= dt * (c.kind === 'storm' ? 0.008 : 0.011)
        if (c.water <= 0.12) {
          c.kind = c.kind === 'storm' ? 'rain' : 'fair'
          c.water = c.kind === 'rain' ? 0.6 : 1
        }
      }
      if (cur.heat > 0.4 && c.kind === 'fair' && !c.dying) {
        c.size -= dt * 0.02 * cur.heat
        if (c.size < 0.55) c.dying = true
      }
      // Storm clouds flicker from within now and then.
      c.glow = Math.max(0, c.glow - dt * 4)
      if (c.kind === 'storm' && c.precip > 0.4 && rand() < dt * 0.5) c.glow = 0.5 + rand() * 0.5
      if (Math.hypot(c.x, c.z) > CLOUD_BOUNDS) c.dying = true
      c.appear = clamp(c.appear + (c.dying ? -dt / 2.2 : dt / 1.6), 0, 1)
      if (c.dying && c.appear <= 0) {
        this.clouds.splice(i, 1)
        continue
      }
      const kk = 1 - Math.exp(-dt * 0.7)
      c.dark += (KIND_DARK[c.kind] - c.dark) * kk
      const wantPrecip = c.dying || this.time < c.dryUntil ? 0 : KIND_PRECIP[c.kind]
      c.precip += (wantPrecip - c.precip) * (1 - Math.exp(-dt * 0.5))

      if (c.kind === 'storm' && (c.precip > 0.6 || this.time < c.dryUntil) && !c.dying) {
        c.nextStrike -= dt
        if (c.nextStrike <= 0) {
          c.nextStrike = (16 - 14.5 * cur.stormActivity) * (0.6 + rand() * 0.8)
          const ang = rand() * Math.PI * 2
          const d = rand() * c.size * 0.9
          // Target y is resolved by the scene (ground height); NaN marks "find ground".
          this.strike(c.x + Math.cos(ang) * d, Number.NaN, c.z + Math.sin(ang) * d, c)
        }
      }
    }

    // The Fog setting (slider / preset) keeps low banks drifting over the valley, so it's
    // visible fog and not just a hazier horizon. Painted banks are left alone.
    const wantAuto = this.clearing > 0 ? 0 : Math.round(smoothstep(0.08, 0.9, cur.fog) * 16)
    let autoCount = 0
    for (const f of this.fogBanks) if (f.auto && f.age < f.life) autoCount++
    this.fogSpawn -= dt
    if (autoCount < wantAuto && this.fogSpawn <= 0) {
      const ang = rand() * Math.PI * 2
      const rr = Math.sqrt(rand()) * 0.85
      this.addFog(Math.cos(ang) * 9.5 * rr, Math.sin(ang) * 8 * rr, 1.6 + rand() * 1.1, true)
      this.fogSpawn = 0.35
    } else if (autoCount > wantAuto) {
      const f = this.fogBanks.find((b) => b.auto && b.age < b.life)
      if (f) f.age = f.life
    }

    // Fog banks drift slowly and burn off with sun, heat and wind.
    for (let i = this.fogBanks.length - 1; i >= 0; i--) {
      const f = this.fogBanks[i]
      f.age += dt
      // Automatic banks persist while the setting holds them (they slowly refresh themselves).
      if (f.auto && autoCount <= wantAuto && f.age > f.life * 0.8) f.age = f.life * 0.8 * rand()
      if (f.auto && Math.hypot(f.x / 11, f.z / 9.5) > 1) f.age = Math.max(f.age, f.life)
      this.flowAt(f.x, f.z, flow)
      f.x += (Math.cos(a) * drift * 0.35 + flow[0] * 1.2) * dt
      f.z += (Math.sin(a) * drift * 0.35 + flow[1] * 1.2) * dt
      const burn = 1 + cur.heat * 4 + wind * 3 + Math.max(0, sunUp) * 0.5
      // Painted banks burn off in sun, heat and wind; automatic ones follow the Fog setting instead.
      const dying = (f.auto ? f.age : f.age * burn) > f.life
      f.appear = clamp(f.appear + (dying ? -dt / (this.clearing > 0 ? 1.2 : 6) : dt / 2.5), 0, 1)
      if (dying && f.appear <= 0) this.fogBanks.splice(i, 1)
    }

    // Fires: fed by heat and wind, drowned by rain.
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]
      f.age += dt
      const rain = this.precipAt(f.x, f.z) * (1 - env.uSnow.value * 0.5)
      if (this.clearing > 0) f.strength = 0
      f.strength += dt * (0.02 * cur.heat + 0.01 * wind - 0.025 - rain * 0.35)
      f.strength = Math.min(f.strength, 1)
      if (f.strength <= 0 || f.age > 40) this.fires.splice(i, 1)
    }

    // Lake ice forms after a while below freezing and thaws above it.
    const freeze = this.clearing > 0 ? -0.5 : this.temperature < -1 ? 0.035 : this.temperature > 1 ? -0.05 - cur.heat * 0.1 : 0
    this.ice = clamp(this.ice + freeze * dt, 0, 1)
    env.uIce.value = this.ice

    // Coverage: keep a number of drifting auto clouds.
    const want = Math.round(cur.coverage * 10)
    const autos = this.clouds.filter((c) => c.auto && !c.dying)
    const users = this.clouds.filter((c) => !c.auto && !c.dying).length
    if (autos.length + users < want && rand() < dt * 0.6) this.spawnAuto(false)
    if (autos.length > want && rand() < dt * 0.3) autos[0].dying = true

    // Uniforms.
    let cover = 0
    let darkSum = 0
    let wSum = 0
    const n = Math.min(this.clouds.length, MAX_CLOUDS)
    for (let i = 0; i < MAX_CLOUDS; i++) {
      const c = this.clouds[i]
      if (i < n && c) {
        env.uClouds.value[i].set(c.x, c.z, c.size * 1.45, clamp(c.precip * c.appear * (0.15 + cur.precipitation * 1.15), 0, 1))
        env.uCloudsB.value[i].set(c.y, c.dark, c.glow, 0)
        const w = c.appear * c.size * c.size
        cover += w * (0.35 + c.dark)
        darkSum += w * c.dark
        wSum += w
      } else {
        env.uClouds.value[i].set(0, 0, 0, 0)
      }
    }
    env.uCloudCount.value = n
    this.overcast = smoothstep(0, 5, cover)
    env.uOvercast.value = this.overcast
    this.gloom = this.overcast * (wSum > 0 ? darkSum / wSum : 0)
    env.uSnow.value = 1 - smoothstep(-0.5, 2, this.temperature)
    const bankFog = this.fogBanks.reduce((m, f) => m + f.appear * f.r * (f.auto ? 0.006 : 0.02), 0)
    env.uFog.value = clamp(cur.fog + bankFog, 0, 1) * (this.clearing > 0 ? 0.5 : 1)
    env.uHeat.value = cur.heat * clamp(sunUp * 3, 0, 1)
    env.uFlash.value = Math.max(0, env.uFlash.value - dt * 3.2)
  },
}

// Start with a few friendly clouds.
for (let i = 0; i < 3; i++) weather.spawnAuto(true)
for (const c of weather.clouds) c.appear = 1
