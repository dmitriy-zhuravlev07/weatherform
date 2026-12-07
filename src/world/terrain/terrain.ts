import { createNoise2D } from 'simplex-noise'
import { ISLAND } from './config'
import { TAU, clamp, distToPolyline, distToSegment, lerp, mulberry32, smoothstep } from '../../utils/math'

export interface TerrainSample {
  h: number
  /** Distance to lake center divided by (noisy) lake radius: < 1 is inside the lake. */
  lakeT: number
  /** 0..1 how close to the village center (1 = flattened core). */
  village: number
  /** 0..1 stream bed influence. */
  stream: number
  /** 0..1 outlet channel influence. */
  outlet: number
  /** 0..1 how much of the height comes from mountains. */
  mountain: number
  /** Normalized distance to rim: < 1 is inside the island. */
  edgeT: number
}

export interface Terrain {
  seed: number
  waterLevel: number
  sample(x: number, z: number): TerrainSample
  height(x: number, z: number): number
  /** Outline radius multiplier for a polar angle on the base ellipse. */
  edgeScale(theta: number): number
  /** Point on the island rim at a given polar angle. */
  rimPoint(theta: number, scale?: number): [number, number]
  outlet: { start: [number, number]; end: [number, number] }
  noise: (x: number, z: number) => number
}

export function createTerrain(seed: number = ISLAND.seed): Terrain {
  const rand = mulberry32(seed)
  const nBase = createNoise2D(rand)
  const nWarp = createNoise2D(rand)
  const nRidge = createNoise2D(rand)
  const nDetail = createNoise2D(rand)
  const nLake = createNoise2D(rand)
  const phase = [rand() * TAU, rand() * TAU, rand() * TAU]

  const { radiusX: rx, radiusZ: rz, waterLevel: W, lake, village, peaks } = ISLAND

  // Organic outline: low harmonics for the overall shape plus noise for coves and points.
  const nRim = createNoise2D(rand)
  const edgeScale = (th: number) => {
    const c = Math.cos(th)
    const s = Math.sin(th)
    return (
      1 +
      0.045 * Math.sin(2 * th + phase[0]) +
      0.028 * Math.sin(3 * th + phase[1]) +
      0.06 * nRim(c * 1.8, s * 1.8) +
      0.022 * nRim(c * 4.5 + 9, s * 4.5 - 4)
    )
  }

  const rimPoint = (th: number, scale = 1): [number, number] => {
    const e = edgeScale(th) * scale
    return [Math.cos(th) * rx * e, Math.sin(th) * rz * e]
  }

  const edgeT = (x: number, z: number) => {
    const th = Math.atan2(z / rz, x / rx)
    return Math.hypot(x / rx, z / rz) / edgeScale(th)
  }

  const fbm = (x: number, z: number, oct = 4) => {
    let amp = 0.5
    let freq = 1
    let sum = 0
    let norm = 0
    for (let i = 0; i < oct; i++) {
      sum += amp * nBase(x * freq, z * freq)
      norm += amp
      amp *= 0.5
      freq *= 2.03
    }
    return sum / norm
  }

  // Outlet runs from lake center toward the rim along outletAngle.
  const dir: [number, number] = [Math.cos(ISLAND.outletAngle), Math.sin(ISLAND.outletAngle)]
  let end: [number, number] = [lake.x, lake.z]
  for (let s = 0; s < 30; s += 0.05) {
    const p: [number, number] = [lake.x + dir[0] * s, lake.z + dir[1] * s]
    end = p
    if (edgeT(p[0], p[1]) > 1.06) break
  }
  const outlet = { start: [lake.x, lake.z] as [number, number], end }

  const sample = (x: number, z: number): TerrainSample => {
    const eT = edgeT(x, z)

    // Rolling meadow base, softly rounded toward the rim.
    let h = ISLAND.baseHeight + fbm(x * 0.11, z * 0.11) * 0.35
    h -= smoothstep(0.8, 1.0, eT) * 0.28

    // Mountains: warped cones with ridged detail.
    const wx = x + nWarp(x * 0.22, z * 0.22) * 0.9
    const wz = z + nWarp(z * 0.22 + 7.3, x * 0.22 - 3.1) * 0.9
    let mtn = 0
    for (const p of peaks) {
      const d = Math.hypot(wx - p.x, wz - p.z) / p.radius
      const f = clamp(1 - d, 0, 1)
      const s = f * f * (3 - 2 * f)
      mtn = Math.max(mtn, p.height * Math.pow(s, 1.2))
    }
    const ridge = 1 - Math.abs(nRidge(x * 0.42, z * 0.42))
    mtn *= 0.78 + 0.38 * ridge * ridge
    h += mtn
    const mountain = clamp(mtn / 2.2, 0, 1)

    // Village terrace.
    const dv = Math.hypot(x - village.x, z - village.z) / village.radius
    const vw = 1 - smoothstep(0.55, 1.0, dv)
    h = lerp(h, village.height + fbm(x * 0.5, z * 0.5) * 0.04, vw)

    // Stream bed.
    const st = distToPolyline(x, z, ISLAND.stream)
    const sw = (1 - smoothstep(0.1, 0.42, st.d)) * smoothstep(0.0, 0.08, st.s)
    h -= 0.26 * sw

    // Lake basin with a noisy shoreline.
    const la = Math.atan2(z - lake.z, x - lake.x)
    const R = lake.radius * (1 + 0.14 * nLake(Math.cos(la) * 0.9 + 11, Math.sin(la) * 0.9 - 5))
    const lakeT = Math.hypot(x - lake.x, z - lake.z) / R
    const bed = lakeT < 1 ? W - lake.depth * (1 - lakeT * lakeT) : W + 0.2 * (lakeT - 1)
    h = lerp(bed, h, smoothstep(1.05, 1.55, lakeT))

    // Outlet channel to the rim, kept just below water level so the lake spills over.
    const o = distToSegment(x, z, outlet.start[0], outlet.start[1], outlet.end[0], outlet.end[1])
    const ow = (1 - smoothstep(0.3, 0.75, o.d)) * smoothstep(0.0, 0.15, o.t)
    h = lerp(h, Math.min(h, W - 0.14), ow)

    // Small facet-scale bumps.
    h += nDetail(x * 1.3, z * 1.3) * 0.04

    return { h, lakeT, village: vw, stream: sw, outlet: ow, mountain, edgeT: eT }
  }

  return {
    seed,
    waterLevel: W,
    sample,
    height: (x, z) => sample(x, z).h,
    edgeScale,
    rimPoint,
    outlet,
    noise: nDetail,
  }
}
