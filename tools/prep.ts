/**
 * Dev-only sound prep. Decodes the raw CC0 recordings in /sounds-src with the browser's own
 * decoders, finds the cleanest stretch of each (no bumps, cars, aircraft, clicks), turns it into a
 * seamless equal-power crossfaded loop (or cuts thunder one-shots), levels it and encodes MP3.
 * Results are written to public/sounds via the dev server (see vite.config.ts).
 */
import { Mp3Encoder } from '@breezystack/lamejs'

const SR = 44100
const HOP = 2205 // 50 ms analysis frames
const XFADE = 2.5 // seconds of crossfade at the loop seam

interface LoopJob {
  kind: 'loop'
  out: string
  src: string
  /** Loop length, seconds. */
  len: number
  prefer?: 'quiet' | 'loud'
  /** Penalise low-frequency rumble (cars, aircraft, handling noise). */
  lowWeight?: number
  /** Natural transients (fire): judge outliers on 1 s blocks, not 50 ms frames. */
  transient?: boolean
  /** Source time ranges to skip, seconds. */
  avoid?: [number, number][]
  /** Target RMS, dBFS. */
  rmsDb?: number
  kbps?: number
}

interface ShotJob {
  kind: 'shots'
  out: string[]
  src: string
  maxLen: number
}

type Job = LoopJob | ShotJob

const S = '/sounds-src/'
const JOBS: Job[] = [
  { kind: 'loop', out: 'rain-light', src: '167034__soundrecorder7__light-rain.wav', len: 18, rmsDb: -22 },
  { kind: 'loop', out: 'rain-heavy', src: '39890__aesqe__rain_04_vague_background_thundering.flac', len: 30, lowWeight: 5, rmsDb: -20 },
  { kind: 'loop', out: 'crickets', src: '175020__sengjinn__ambience-night-field-cricket-01.wav', len: 30, rmsDb: -24 },
  { kind: 'loop', out: 'fire-small', src: '363092__thewoodlandnomad__fire-crackle-and-flames-002.wav', len: 15, transient: true, rmsDb: -22 },
  { kind: 'loop', out: 'fire-big', src: '181563__kingsrow__fire-crackling-01.wav', len: 22, transient: true, avoid: [[27, 999]], rmsDb: -20 },
  { kind: 'loop', out: 'waterfall', src: '321886__nsmusic__waterfall.wav', len: 30, lowWeight: 1, rmsDb: -22 },
  { kind: 'loop', out: 'stream', src: '446019__burghrecords__gentle-stream-natural-stream-sound.wav', len: 30, lowWeight: 2, rmsDb: -22 },
  { kind: 'loop', out: 'birds', src: '466242__richwise__dawn-chorus-hampshire-countryside-springtime.wav', len: 45, lowWeight: 8, rmsDb: -24, kbps: 128 },
  { kind: 'loop', out: 'wind-strong', src: '575245__trp__wind-winter-strong-trees-cold-08.mp3', len: 30, prefer: 'loud', lowWeight: 1, rmsDb: -20 },
  { kind: 'loop', out: 'wind-soft', src: '575245__trp__wind-winter-strong-trees-cold-08.mp3', len: 30, prefer: 'quiet', lowWeight: 1, rmsDb: -22 },
  { kind: 'shots', out: ['thunder-1', 'thunder-2'], src: '194364__dave-welsh__thunder-clap-owb-ky-441x16.wav', maxLen: 12 },
  { kind: 'shots', out: ['thunder-3'], src: '244053__lennyboy__thunder.ogg', maxLen: 14 },
  { kind: 'shots', out: ['thunder-4'], src: '495483__klangfabrik__thunder-with-synth-2.wav', maxLen: 12 },
]

const logEl = document.getElementById('log')!
const outEl = document.getElementById('out')!
const log = (s: string) => {
  logEl.textContent += s + '\n'
  console.log(s)
}

async function decode(file: string): Promise<Float32Array[]> {
  const res = await fetch(S + file)
  if (!res.ok) throw new Error(`fetch ${file}: ${res.status}`)
  const ctx = new OfflineAudioContext(2, 1, SR)
  const buf = await ctx.decodeAudioData(await res.arrayBuffer())
  const L = buf.getChannelData(0)
  // Downmix >2 channels to stereo; duplicate mono.
  if (buf.numberOfChannels === 1) return [L, L.slice()]
  if (buf.numberOfChannels === 2) return [L, buf.getChannelData(1)]
  const l = new Float32Array(buf.length)
  const r = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    const t = c % 2 === 0 ? l : r
    for (let i = 0; i < d.length; i++) t[i] += d[i] / Math.ceil(buf.numberOfChannels / 2)
  }
  return [l, r]
}

interface Features {
  rms: Float32Array
  low: Float32Array
  dmax: Float32Array
  peak: Float32Array
  n: number
}

function analyse([L, R]: Float32Array[]): Features {
  const n = Math.floor(L.length / HOP)
  const rms = new Float32Array(n)
  const low = new Float32Array(n)
  const dmax = new Float32Array(n)
  const peak = new Float32Array(n)
  const a = Math.exp((-2 * Math.PI * 180) / SR)
  let lp = 0
  let prev = 0
  for (let f = 0; f < n; f++) {
    let s = 0
    let sl = 0
    let dm = 0
    let pk = 0
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      const x = (L[i] + R[i]) * 0.5
      lp = (1 - a) * x + a * lp
      s += x * x
      sl += lp * lp
      const d = Math.abs(x - prev)
      if (d > dm) dm = d
      const ax = Math.abs(x)
      if (ax > pk) pk = ax
      prev = x
    }
    rms[f] = Math.sqrt(s / HOP)
    low[f] = Math.sqrt(sl / HOP)
    dmax[f] = dm
    peak[f] = pk
  }
  return { rms, low, dmax, peak, n }
}

const median = (a: ArrayLike<number>) => {
  const s = Array.from(a).sort((x, y) => x - y)
  return s[Math.floor(s.length / 2)] || 1e-9
}

/** Per-frame "this sounds off" flags: sudden loud bumps, rumble bursts, clicks. */
function outliers(F: Features, job: LoopJob): Uint8Array {
  const out = new Uint8Array(F.n)
  const block = job.transient ? 20 : 1
  const blockRms = new Float32Array(F.n)
  for (let f = 0; f < F.n; f++) {
    let s = 0
    let c = 0
    for (let k = Math.max(0, f - (block >> 1)); k < Math.min(F.n, f + (block >> 1) + 1); k++) {
      s += F.rms[k] * F.rms[k]
      c++
    }
    blockRms[f] = Math.sqrt(s / c)
  }
  const mRms = median(blockRms)
  const ratio = Float32Array.from(F.low, (l, i) => l / (F.rms[i] + 1e-9))
  const mRatio = median(ratio)
  const mLow = median(F.low)
  const mD = median(F.dmax)
  for (let f = 0; f < F.n; f++) {
    const loud = blockRms[f] > mRms * (job.transient ? 1.8 : 2.0) || blockRms[f] < mRms * 0.35
    const rumble = F.low[f] > mLow * 2.5 && ratio[f] > mRatio * 1.6
    const click = !job.transient && F.dmax[f] > mD * 6
    if (loud || rumble || click) out[f] = 1
  }
  for (const [a, b] of job.avoid ?? []) for (let f = Math.floor((a * SR) / HOP); f < Math.min(F.n, (b * SR) / HOP); f++) out[f] = 1
  // Handling noise at the very start/end of field recordings.
  for (let f = 0; f < Math.min(F.n, 20); f++) out[f] = 1
  for (let f = Math.max(0, F.n - 20); f < F.n; f++) out[f] = 1
  return out
}

function pickWindow(F: Features, bad: Uint8Array, job: LoopJob) {
  const W = Math.round(((job.len + XFADE) * SR) / HOP)
  if (W >= F.n) throw new Error(`${job.out}: source shorter than loop`)
  const mRms = median(F.rms)
  const ratioAll = Float32Array.from(F.low, (l, i) => l / (F.rms[i] + 1e-9))
  const mRatio = median(ratioAll)
  let best = { start: 0, score: Infinity, outliers: 0 }
  for (let s = 0; s + W < F.n; s += 10) {
    let o = 0
    let sum = 0
    let sum2 = 0
    let r = 0
    for (let f = s; f < s + W; f++) {
      o += bad[f]
      sum += F.rms[f]
      sum2 += F.rms[f] * F.rms[f]
      r += ratioAll[f]
    }
    const mean = sum / W
    // Smoothness on 1 s blocks.
    let prevB = -1
    let jump = 0
    for (let f = s; f + 20 <= s + W; f += 20) {
      let b = 0
      for (let k = f; k < f + 20; k++) b += F.rms[k]
      b /= 20
      if (prevB > 0) jump += Math.abs(Math.log(b / prevB))
      prevB = b
    }
    const cv = Math.sqrt(Math.max(0, sum2 / W - mean * mean)) / (mean + 1e-9)
    let score = (o / W) * 400 + cv * (job.transient ? 3 : 12) + jump * 2 + (r / W / mRatio) * (job.lowWeight ?? 0)
    if (job.prefer === 'quiet') score += (mean / mRms) * 6
    if (job.prefer === 'loud') score -= (mean / mRms) * 6
    if (score < best.score) best = { start: s, score, outliers: o }
  }
  return best
}

function makeLoop([L, R]: Float32Array[], startFrame: number, job: LoopJob): Float32Array[] {
  const s0 = startFrame * HOP
  const n = Math.round(job.len * SR)
  const c = Math.round(XFADE * SR)
  const out = [new Float32Array(n), new Float32Array(n)]
  ;[L, R].forEach((src, ch) => {
    const o = out[ch]
    for (let i = 0; i < n; i++) o[i] = src[s0 + i]
    // Equal-power crossfade: the head fades in while the tail beyond the loop end fades out.
    for (let i = 0; i < c; i++) {
      const t = (i / c) * (Math.PI / 2)
      o[i] = src[s0 + i] * Math.sin(t) + src[s0 + n + i] * Math.cos(t)
    }
  })
  return out
}

/** Gentle high-pass (removes rumble/DC), then RMS levelling with a peak ceiling. */
function level(ch: Float32Array[], rmsDb: number, ceiling = 0.89) {
  const a = Math.exp((-2 * Math.PI * 35) / SR)
  for (const d of ch) {
    let px = 0
    let py = 0
    for (let i = 0; i < d.length; i++) {
      const y = a * (py + d[i] - px)
      px = d[i]
      py = y
      d[i] = y
    }
  }
  let s = 0
  let pk = 0
  for (const d of ch)
    for (let i = 0; i < d.length; i++) {
      s += d[i] * d[i]
      pk = Math.max(pk, Math.abs(d[i]))
    }
  const rms = Math.sqrt(s / (ch.length * ch[0].length))
  // Reach the target level; rare spikes (crackles, a gust) go through a soft knee instead of
  // dragging the whole loop down. Allow peaks up to 4× the ceiling before the knee.
  const g = Math.min(Math.pow(10, rmsDb / 20) / (rms + 1e-9), (ceiling * 4) / (pk + 1e-9))
  const knee = 0.6
  let s2 = 0
  for (const d of ch)
    for (let i = 0; i < d.length; i++) {
      let v = d[i] * g
      const av = Math.abs(v)
      if (av > knee) v = Math.sign(v) * (knee + (ceiling - knee) * Math.tanh((av - knee) / (ceiling - knee)))
      d[i] = v
      s2 += v * v
    }
  return 20 * Math.log10(Math.sqrt(s2 / (ch.length * ch[0].length)) + 1e-9)
}

function cutShots([L, R]: Float32Array[], count: number, maxLen: number) {
  // 100 ms envelope.
  const hop = 4410
  const n = Math.floor(L.length / hop)
  const env = new Float32Array(n)
  for (let f = 0; f < n; f++) {
    let s = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) s += ((L[i] + R[i]) * 0.5) ** 2
    env[f] = Math.sqrt(s / hop)
  }
  const sorted = Array.from(env).sort((a, b) => a - b)
  const floor = sorted[Math.floor(n * 0.2)] + 1e-6
  const peaks: number[] = []
  const order = Array.from(env.keys()).sort((a, b) => env[b] - env[a])
  for (const f of order) {
    if (env[f] < floor * 4) break
    if (peaks.every((p) => Math.abs(p - f) > 80)) peaks.push(f)
    if (peaks.length >= count) break
  }
  if (!peaks.length) peaks.push(order[0])
  return peaks.map((p) => {
    let a = p
    while (a > 0 && p - a < 25 && env[a - 1] > env[p] * 0.08) a--
    a = Math.max(0, a - 2)
    let b = p
    const stopAt = Math.max(env[p] * 0.03, floor * 1.5)
    while (b < n - 1 && (b - a) * 0.1 < maxLen && env[b] > stopAt) b++
    const s0 = a * hop
    const len = Math.min(L.length - s0, (b - a) * hop)
    const ch = [L.slice(s0, s0 + len), R.slice(s0, s0 + len)]
    const fi = Math.round(0.02 * SR)
    const fo = Math.round(len * 0.35)
    for (const d of ch) {
      for (let i = 0; i < fi; i++) d[i] *= i / fi
      for (let i = 0; i < fo; i++) d[len - 1 - i] *= Math.pow(i / fo, 1.6)
    }
    return { ch, start: s0 / SR, len: len / SR }
  })
}

function peakLevel(ch: Float32Array[], target = 0.85) {
  let pk = 0
  for (const d of ch) for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]))
  const g = target / (pk + 1e-9)
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= g
}

function encode([L, R]: Float32Array[], kbps: number): Blob {
  const enc = new Mp3Encoder(2, SR, kbps)
  const toI16 = (d: Float32Array) => Int16Array.from(d, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767))))
  const l = toI16(L)
  const r = toI16(R)
  const parts: Uint8Array[] = []
  for (let i = 0; i < l.length; i += 1152) {
    const b = enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152))
    if (b.length) parts.push(new Uint8Array(b))
  }
  const end = enc.flush()
  if (end.length) parts.push(new Uint8Array(end))
  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' })
}

async function save(name: string, body: Blob | string) {
  const res = await fetch(`/__wf/save?name=${encodeURIComponent(name)}`, { method: 'POST', body })
  if (!res.ok) throw new Error(`save ${name}: ${res.status}`)
}

function draw(title: string, F: Features, bad: Uint8Array | null, regions: [number, number][]) {
  const row = document.createElement('div')
  row.className = 'row'
  const label = document.createElement('b')
  label.textContent = title
  row.appendChild(label)
  const cv = document.createElement('canvas')
  cv.width = 1400
  cv.height = 70
  row.appendChild(cv)
  outEl.appendChild(row)
  const g = cv.getContext('2d')!
  const max = Math.max(...F.peak) || 1
  const x = (f: number) => (f / F.n) * cv.width
  g.fillStyle = 'rgba(110,231,160,0.25)'
  for (const [a, b] of regions) g.fillRect(x((a * SR) / HOP), 0, x((b * SR) / HOP) - x((a * SR) / HOP), 70)
  if (bad) {
    g.fillStyle = 'rgba(255,100,90,0.8)'
    for (let f = 0; f < F.n; f++) if (bad[f]) g.fillRect(x(f), 64, Math.max(1, x(1)), 6)
  }
  g.fillStyle = '#8fd6ff'
  for (let f = 0; f < F.n; f++) {
    const h = (F.rms[f] / max) * 120
    g.fillRect(x(f), 35 - h / 2, Math.max(1, x(1)), h)
  }
  g.fillStyle = '#ffb46b'
  for (let f = 0; f < F.n; f++) {
    const h = (F.low[f] / max) * 120
    g.fillRect(x(f), 35 - h / 2, Math.max(1, x(1)), Math.max(0.5, h * 0.15))
  }
}

async function run() {
  const report: Record<string, unknown> = {}
  for (const job of JOBS) {
    const t0 = performance.now()
    try {
      const ch = await decode(job.src)
      const F = analyse(ch)
      const dur = ch[0].length / SR
      if (job.kind === 'loop') {
        const bad = outliers(F, job)
        const best = pickWindow(F, bad, job)
        const start = (best.start * HOP) / SR
        const loop = makeLoop(ch, best.start, job)
        const db = level(loop, job.rmsDb ?? -22)
        await save(`${job.out}.mp3`, encode(loop, job.kbps ?? 112))
        draw(`${job.out} ← ${job.src} (${dur.toFixed(0)} s) · ${start.toFixed(1)}–${(start + job.len).toFixed(1)} s · outlier frames ${best.outliers}`, F, bad, [[start, start + job.len + XFADE]])
        report[job.out] = { src: job.src, start: +start.toFixed(2), len: job.len, outliers: best.outliers, score: +best.score.toFixed(2), rmsDb: +db.toFixed(1) }
      } else {
        const shots = cutShots(ch, job.out.length, job.maxLen)
        for (let i = 0; i < job.out.length && i < shots.length; i++) {
          peakLevel(shots[i].ch)
          await save(`${job.out[i]}.mp3`, encode(shots[i].ch, 128))
          report[job.out[i]] = { src: job.src, start: +shots[i].start.toFixed(2), len: +shots[i].len.toFixed(2) }
        }
        draw(`${job.out.join(', ')} ← ${job.src} (${dur.toFixed(0)} s)`, F, null, shots.map((s) => [s.start, s.start + s.len] as [number, number]))
      }
      log(`✓ ${job.kind === 'loop' ? job.out : job.out.join(', ')}  (${((performance.now() - t0) / 1000).toFixed(1)} s)`)
    } catch (e) {
      log(`✗ ${job.kind === 'loop' ? job.out : job.out.join(', ')}: ${e instanceof Error ? e.message : e}`)
    }
  }
  // Report lands next to the loops; move it to sounds-src/ if you don't want it shipped.
  await save('report.json', JSON.stringify(report, null, 2))
  log('done')
  document.body.dataset.done = '1'
}

document.getElementById('run')!.addEventListener('click', run)
if (location.hash === '#auto') run()
