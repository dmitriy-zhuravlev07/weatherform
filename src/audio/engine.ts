/**
 * Soundscape — CC0 field recordings (public/sounds, cleaned up by tools/sounds.html) for the
 * main beds and thunder, plus Web Audio synthesis for the rest: gale whistle, rain drops, pad.
 * Until the recordings have loaded (or if they fail) synthesized versions of every layer play.
 * Layers: wind, rain, stream + waterfall, thunder, crickets, birds, fire, a soft pad.
 * The world pushes a small state snapshot ~10× a second via update().
 */

export interface SoundState {
  /** 0..1 wind strength */
  wind: number
  /** Extra gust (0..1) on top of the wind. */
  gust: number
  /** 0..1 rain loudness (already excluding snow). */
  rain: number
  /** 0..1 snowfall (muffles the world). */
  snow: number
  /** 0..1 */
  night: number
  /** 0..1 how much the lake/waterfall are frozen. */
  ice: number
  /** Air temperature °C */
  temperature: number
  /** Season weights. */
  spring: number
  summer: number
  autumn: number
  winter: number
  /** Total fire strength (0..~2). */
  fire: number
  /** 0..1 fog */
  fog: number
  /** Hours 0..24 */
  hours: number
  /** 0 (close) .. 1 (far) camera distance. */
  zoom: number
}

type NoiseKind = 'white' | 'pink' | 'brown'

function makeNoise(ctx: AudioContext, kind: NoiseKind, seconds = 4) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    let last = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') d[i] = w
      else if (kind === 'pink') {
        // Paul Kellet's refined pink filter.
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      } else {
        last = (last + 0.02 * w) / 1.02
        d[i] = last * 3.5
      }
    }
  }
  return buf
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export class Soundscape {
  ctx: AudioContext
  private master: GainNode
  private muffle: BiquadFilterNode
  private noise: Record<NoiseKind, AudioBuffer>
  private n: Record<string, GainNode | BiquadFilterNode> = {}
  private gustWalk = 0
  private nextBird = 0
  private nextDrop = 0
  private nextCrackle = 0
  private volume = 0.8
  private enabled = false
  /** Decoded recordings by name. */
  private samples: Record<string, AudioBuffer> = {}
  /** Gain of each looping recording. */
  private sl: Record<string, GainNode> = {}
  ready = false
  private birdSwell = 0.8

  constructor() {
    this.ctx = new AudioContext()
    const ctx = this.ctx
    this.noise = { white: makeNoise(ctx, 'white'), pink: makeNoise(ctx, 'pink'), brown: makeNoise(ctx, 'brown') }

    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.ratio.value = 3
    comp.attack.value = 0.01
    comp.release.value = 0.4
    comp.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.muffle = this.filter('lowpass', 18000, 0.5)
    this.muffle.connect(this.master)
    this.master.connect(comp)

    this.buildWind()
    this.buildRain()
    this.buildWater()
    this.buildCrickets()
    this.buildFire()
    this.buildPad()
    this.loadSamples()
  }

  private async loadSamples() {
    const loops = ['wind-soft', 'wind-strong', 'rain-light', 'rain-heavy', 'stream', 'waterfall', 'crickets', 'birds', 'fire-small', 'fire-big']
    const shots = ['thunder-1', 'thunder-2', 'thunder-3', 'thunder-4']
    try {
      await Promise.all(
        [...loops, ...shots].map(async (name) => {
          const res = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`)
          if (!res.ok) throw new Error(`${name}: ${res.status}`)
          this.samples[name] = await this.ctx.decodeAudioData(await res.arrayBuffer())
        }),
      )
    } catch (e) {
      console.warn('Weatherform: recordings unavailable, using synthesized sound only.', e)
      return
    }
    for (const name of loops) {
      const src = this.ctx.createBufferSource()
      src.buffer = this.samples[name]
      src.loop = true
      // MP3 adds the LAME encoder delay (576 + 529 samples) in front and padding at the end;
      // loop exactly the authored whole-second span so the crossfaded seam stays seamless.
      src.loopStart = 1105 / 44100 // files are 44.1 kHz; decoding may resample, seconds stay true
      src.loopEnd = src.loopStart + Math.floor(src.buffer.duration - src.loopStart)
      const g = this.gain(0)
      src.connect(g).connect(this.muffle)
      // Random offset so the loop point never lines up with other layers.
      src.start(0, src.loopStart + Math.random() * (src.loopEnd - src.loopStart))
      this.sl[name] = g
    }
    this.ready = true
  }

  // ── helpers ───────────────────────────────────────────────────────────────
  private filter(type: BiquadFilterType, freq: number, q = 0.7) {
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    return f
  }

  private gain(v = 0) {
    const g = this.ctx.createGain()
    g.gain.value = v
    return g
  }

  private loop(kind: NoiseKind, rate = 1) {
    const s = this.ctx.createBufferSource()
    s.buffer = this.noise[kind]
    s.loop = true
    s.playbackRate.value = rate
    // Random start so layers sharing a buffer don't phase.
    s.start(0, Math.random() * 3)
    return s
  }

  /** Chain nodes, last one into the world bus. */
  private chain(...nodes: AudioNode[]) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1])
    nodes[nodes.length - 1].connect(this.muffle)
  }

  private to(p: AudioParam, v: number, t = 0.4) {
    p.setTargetAtTime(v, this.ctx.currentTime, t)
  }

  // ── layers ────────────────────────────────────────────────────────────────
  private buildWind() {
    const body = this.filter('bandpass', 400, 0.7)
    const bodyGain = this.gain()
    this.chain(this.loop('brown'), body, bodyGain)
    // A thin whistle that only shows up in strong wind.
    const whistle = this.filter('bandpass', 1400, 9)
    const whistleGain = this.gain()
    this.chain(this.loop('pink', 0.9), whistle, whistleGain)
    Object.assign(this.n, { windBody: body, windGain: bodyGain, whistle, whistleGain })
  }

  private buildRain() {
    const hp = this.filter('highpass', 500, 0.5)
    const lp = this.filter('lowpass', 7500, 0.5)
    const g = this.gain()
    this.chain(this.loop('pink'), hp, lp, g)
    // Patter: brighter hiss that flickers.
    const hp2 = this.filter('highpass', 3500, 0.7)
    const g2 = this.gain()
    this.chain(this.loop('white'), hp2, g2)
    Object.assign(this.n, { rainGain: g, patterGain: g2 })
    // Drops on leaves/roofs: scheduled clicks share this bus.
    const drops = this.gain(1)
    drops.connect(this.muffle)
    this.n.drops = drops
  }

  private buildWater() {
    const lp = this.filter('lowpass', 520, 0.6)
    const stream = this.gain()
    this.chain(this.loop('brown', 1.1), lp, stream)
    const bp = this.filter('bandpass', 1100, 0.45)
    const fall = this.gain()
    this.chain(this.loop('pink', 0.8), bp, fall)
    Object.assign(this.n, { stream, fall })
  }

  private buildCrickets() {
    const out = this.gain()
    out.connect(this.muffle)
    // Two voices: carrier × fast trill × slow chirp gate.
    for (const [f, trill, gate, pan] of [
      [4300, 28, 1.3, -0.5],
      [4700, 33, 0.9, 0.5],
    ] as const) {
      const osc = this.ctx.createOscillator()
      osc.frequency.value = f
      const trillGain = this.gain(0.5)
      const trillLfo = this.ctx.createOscillator()
      trillLfo.type = 'square'
      trillLfo.frequency.value = trill
      const trillDepth = this.gain(0.5)
      trillLfo.connect(trillDepth).connect(trillGain.gain)
      const gateGain = this.gain(0.5)
      const gateLfo = this.ctx.createOscillator()
      gateLfo.type = 'square'
      gateLfo.frequency.value = gate
      const gateDepth = this.gain(0.5)
      gateLfo.connect(gateDepth).connect(gateGain.gain)
      const panner = this.ctx.createStereoPanner()
      panner.pan.value = pan
      osc.connect(trillGain).connect(gateGain).connect(panner).connect(out)
      const t = this.ctx.currentTime + Math.random()
      osc.start(t)
      trillLfo.start(t)
      gateLfo.start(t)
    }
    this.n.crickets = out
  }

  private buildFire() {
    const lp = this.filter('lowpass', 380, 0.6)
    const roar = this.gain()
    this.chain(this.loop('brown', 0.7), lp, roar)
    const crackle = this.gain(1)
    crackle.connect(this.muffle)
    Object.assign(this.n, { fireRoar: roar, crackle })
  }

  private buildPad() {
    const lp = this.filter('lowpass', 900, 0.4)
    const out = this.gain()
    lp.connect(out)
    out.connect(this.muffle)
    // Day: C-major add9 · Night: A-minor add9. Cross-faded.
    const voices = (freqs: number[]) => {
      const g = this.gain()
      for (const f of freqs) {
        for (const det of [-4, 4]) {
          const o = this.ctx.createOscillator()
          o.type = 'triangle'
          o.frequency.value = f
          o.detune.value = det
          const v = this.gain(0.18 / freqs.length)
          o.connect(v).connect(g)
          o.start()
        }
      }
      g.connect(lp)
      return g
    }
    const day = voices([130.81, 196, 329.63, 587.33])
    const night = voices([110, 164.81, 261.63, 493.88])
    // Slow swell so the pad breathes.
    const lfo = this.ctx.createOscillator()
    lfo.frequency.value = 0.05
    const depth = this.gain(300)
    lfo.connect(depth).connect(lp.frequency)
    lfo.start()
    Object.assign(this.n, { pad: out, padDay: day, padNight: night })
  }

  // ── one-shots ─────────────────────────────────────────────────────────────
  /** Thunder: a crack for close strikes plus a long rolling rumble, delayed by distance. */
  thunder(distance: number) {
    if (!this.enabled) return
    const ctx = this.ctx
    const t0 = ctx.currentTime + 0.12 + distance * 0.035
    const loud = 1 / (1 + distance * 0.06)

    if (this.ready) {
      // Close strikes get the sharp claps, distant ones the long rolls; air dulls the highs.
      const pool = distance < 15 ? ['thunder-1', 'thunder-2', 'thunder-4'] : ['thunder-3', 'thunder-4', 'thunder-2']
      const src = ctx.createBufferSource()
      src.buffer = this.samples[pool[Math.floor(Math.random() * pool.length)]]
      src.playbackRate.value = rand(0.88, 1.04)
      const lp = this.filter('lowpass', Math.max(1400, 16000 / (1 + distance * 0.12)), 0.5)
      const g = this.gain(Math.min(1.4, 1.7 * loud))
      src.connect(lp).connect(g).connect(this.muffle)
      src.start(t0)
      return
    }

    if (distance < 16) {
      const crack = ctx.createBufferSource()
      crack.buffer = this.noise.white
      const hp = this.filter('highpass', 1200, 0.6)
      const g = this.gain()
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(0.7 * loud, t0 + 0.008)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35)
      crack.connect(hp).connect(g).connect(this.muffle)
      crack.start(t0, Math.random() * 3, 0.4)
    }

    const src = ctx.createBufferSource()
    src.buffer = this.noise.brown
    src.playbackRate.value = rand(0.55, 0.75)
    const lp = this.filter('lowpass', 260, 0.9)
    lp.frequency.setValueAtTime(320, t0)
    lp.frequency.exponentialRampToValueAtTime(70, t0 + 5)
    const g = this.gain()
    const dur = rand(4, 6.5)
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(1.6 * loud, t0 + 0.12)
    // Rolling: a few random swells as the sound bounces around.
    let t = t0 + 0.4
    while (t < t0 + dur - 1) {
      g.gain.linearRampToValueAtTime(rand(0.5, 1.4) * loud * (1 - (t - t0) / dur), t)
      t += rand(0.25, 0.7)
    }
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur)
    src.connect(lp).connect(g).connect(this.muffle)
    src.start(t0, Math.random() * 2)
    src.stop(t0 + dur + 0.1)
  }

  private bird(t: number) {
    const ctx = this.ctx
    const pan = ctx.createStereoPanner()
    pan.pan.value = rand(-0.8, 0.8)
    const out = this.gain(rand(0.04, 0.09))
    out.connect(pan).connect(this.muffle)
    const style = Math.random()
    const notes = style < 0.4 ? 2 + Math.floor(rand(0, 3)) : style < 0.75 ? 1 : 5 + Math.floor(rand(0, 6))
    const base = rand(2400, 4200)
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator()
      o.type = 'sine'
      const g = this.gain()
      const len = style >= 0.75 ? 0.045 : rand(0.07, 0.16)
      const f0 = base * rand(0.85, 1.2)
      const f1 = style < 0.4 ? f0 * rand(1.2, 1.6) : style < 0.75 ? f0 * rand(0.55, 0.75) : f0 * rand(0.9, 1.1)
      o.frequency.setValueAtTime(f0, t)
      o.frequency.exponentialRampToValueAtTime(f1, t + len)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(1, t + len * 0.2)
      g.gain.exponentialRampToValueAtTime(0.001, t + len)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + len + 0.02)
      t += len + (style >= 0.75 ? 0.02 : rand(0.05, 0.14))
    }
  }

  private drop(t: number, level: number) {
    const o = this.ctx.createOscillator()
    const g = this.gain()
    const f = rand(1800, 4200)
    o.frequency.setValueAtTime(f, t)
    o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.03)
    g.gain.setValueAtTime(level * rand(0.02, 0.06), t)
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.04)
    o.connect(g).connect(this.n.drops)
    o.start(t)
    o.stop(t + 0.05)
  }

  private crack(t: number, level: number) {
    const s = this.ctx.createBufferSource()
    s.buffer = this.noise.white
    const bp = this.filter('bandpass', rand(900, 3200), 1.2)
    const g = this.gain()
    const len = rand(0.004, 0.02)
    g.gain.setValueAtTime(level * rand(0.15, 0.5), t)
    g.gain.exponentialRampToValueAtTime(0.001, t + len)
    s.connect(bp).connect(g).connect(this.n.crackle)
    s.start(t, Math.random() * 3, len + 0.01)
  }

  // ── control ───────────────────────────────────────────────────────────────
  setEnabled(on: boolean) {
    this.enabled = on
    if (on) this.ctx.resume()
    this.to(this.master.gain, on ? this.volume : 0, 0.3)
    if (!on) setTimeout(() => !this.enabled && this.ctx.suspend(), 1200)
  }

  setVolume(v: number) {
    this.volume = v
    if (this.enabled) this.to(this.master.gain, v, 0.1)
  }

  update(s: SoundState, dt: number) {
    if (!this.enabled) return
    const n = this.n as Record<string, GainNode & BiquadFilterNode>
    const near = 1 - s.zoom * 0.45
    /** Synth beds fade out once the recordings are in. */
    const syn = this.ready ? 0 : 1

    // Wind: random-walk gusts on top of the base strength.
    this.gustWalk += (Math.random() - 0.5) * dt * 1.6 - this.gustWalk * dt * 0.5
    const w = clamp01(s.wind + s.gust * 0.6 + this.gustWalk * (0.15 + s.wind * 0.3))
    this.to(n.windGain.gain, syn * (0.03 + Math.pow(w, 1.6) * 0.55) * (1 - s.snow * 0.2))
    this.to(n.windBody.frequency, 260 + w * 700, 0.6)
    this.to(n.whistleGain.gain, Math.pow(clamp01((w - 0.5) / 0.5), 2) * 0.12)
    this.to(n.whistle.frequency, 1100 + w * 900 + this.gustWalk * 400, 0.5)

    // Rain.
    this.to(n.rainGain.gain, syn * Math.pow(s.rain, 0.8) * 0.5 * near, 0.8)
    this.to(n.patterGain.gain, syn * s.rain * (0.05 + Math.random() * 0.05), 0.15)

    // Water: stream + waterfall, quieter when frozen or when far.
    const thaw = 1 - s.ice
    this.to(n.stream.gain, syn * 0.09 * thaw * near, 1)
    this.to(n.fall.gain, syn * 0.07 * thaw * near * near, 1)

    // Crickets: warm summer nights, dry and calm.
    const crickets = s.night * clamp01((s.temperature - 10) / 8) * (s.summer + s.autumn * 0.4) * (1 - s.rain) * (1 - s.wind * 0.7)
    this.to(n.crickets.gain, syn * crickets * 0.035, 1.5)

    // Fire.
    this.to(n.fireRoar.gain, syn * Math.min(1, s.fire) * 0.25 * near, 0.5)

    // Pad: barely there, darker at night, gone in storms.
    this.to(n.pad.gain, 0.06 * (1 - s.rain * 0.6), 2)
    this.to(n.padDay.gain, 1 - s.night, 3)
    this.to(n.padNight.gain, s.night, 3)

    // Snow and fog muffle the highs.
    this.to(this.muffle.frequency, 18000 - s.snow * 13000 - s.fog * 6000, 1)

    // Scheduled one-shots.
    const now = this.ctx.currentTime
    const dawn = Math.exp(-Math.pow((s.hours - 6.5) / 1.6, 2))
    const birds = (1 - s.night) * (s.spring + s.summer + s.autumn * 0.3) * (1 - s.rain) * (1 - clamp01((s.wind - 0.5) * 2)) * (1 + dawn * 2)
    if (this.ready) {
      const sl = this.sl
      // Wind: calm recording in light air, the stormy one takes over as it picks up.
      this.to(sl['wind-soft'].gain, clamp01(0.15 + w * 1.8) * (1 - clamp01((w - 0.45) / 0.4) * 0.75) * 0.85 * (1 - s.snow * 0.2), 0.5)
      this.to(sl['wind-strong'].gain, Math.pow(clamp01((w - 0.3) / 0.55), 1.2) * 1.05, 0.5)
      this.to(sl['rain-light'].gain, clamp01(s.rain * 2.5) * (1 - clamp01((s.rain - 0.45) / 0.45) * 0.8) * 0.9 * near, 0.8)
      this.to(sl['rain-heavy'].gain, clamp01((s.rain - 0.3) / 0.55) * near, 0.8)
      this.to(sl.stream.gain, 0.5 * thaw * near, 1)
      this.to(sl.waterfall.gain, 0.42 * thaw * near * near, 1)
      this.to(sl.crickets.gain, clamp01(crickets * 1.4) * 0.75, 1.5)
      // Birdsong breathes: a slow random swell so the loop never sounds parked.
      this.birdSwell = Math.min(1, Math.max(0.45, this.birdSwell + (Math.random() - 0.5) * dt * 0.6))
      this.to(sl.birds.gain, Math.min(1, birds) * 0.75 * this.birdSwell, 2)
      this.to(sl['fire-small'].gain, Math.min(1, s.fire) * 0.75 * near, 0.5)
      this.to(sl['fire-big'].gain, clamp01(s.fire - 0.8) * 1.2 * near, 0.5)
    }
    if (!this.ready && birds > 0.05 && now >= this.nextBird) {
      this.bird(now + 0.05)
      this.nextBird = now + rand(1.2, 5) / birds
    }
    if (s.rain > 0.05) {
      while (this.nextDrop < now + 0.2) {
        this.nextDrop = Math.max(this.nextDrop, now) + rand(0.01, 0.12) / (s.rain + 0.05)
        this.drop(this.nextDrop, s.rain * (this.ready ? 0.35 : 1))
      }
    }
    if (!this.ready && s.fire > 0.05) {
      while (this.nextCrackle < now + 0.2) {
        this.nextCrackle = Math.max(this.nextCrackle, now) + rand(0.02, 0.18) / Math.min(1.5, s.fire)
        this.crack(this.nextCrackle, Math.min(1, s.fire) * near)
      }
    }
  }
}

let instance: Soundscape | null = null
/** Created lazily on the first user gesture (browsers block audio before that). */
export function getSoundscape() {
  if (!instance) instance = new Soundscape()
  return instance
}
export function peekSoundscape() {
  return instance
}
