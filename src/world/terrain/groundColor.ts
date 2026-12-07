import { Color } from 'three'
import { clamp, distToSegment, smoothstep } from '../../utils/math'
import { PALETTE } from '../palette'
import type { Layout } from '../layout'
import type { Scatter } from '../flora/scatter'
import { ISLAND } from './config'
import type { Terrain, TerrainSample } from './terrain'

const DRY = new Color('#bfc56f')
const LUSH = new Color('#5aa24f')
const FOREST_FLOOR = new Color('#4f8644')
const DIRT = new Color('#b39b74')
const WORN = new Color('#9fb06a')
const MOSS = new Color('#7d9a5c')

export interface GroundColorer {
  /** Ground color at a point. `slope` = 1 − normal.y. Returns a shared Color — copy it. */
  (x: number, z: number, y: number, slope: number, s: TerrainSample): { color: Color; grass: boolean }
}

/**
 * Shared ground coloring so the terrain mesh and the grass blades on it agree:
 * multi-scale meadow patches, dry hilltops, lush shores, forest floor under canopies,
 * trodden dirt on village paths, moss on gentle rock.
 */
export function createGroundColorer(t: Terrain, layout: Layout, scatter: Scatter): GroundColorer {
  const W = t.waterLevel
  const out = new Color()
  const tmp = new Color()

  const canopies = [
    ...scatter.conifers.map((p) => ({ x: p.x, z: p.z, r: 0.55 * p.scale })),
    ...scatter.roundTrees.map((p) => ({ x: p.x, z: p.z, r: 0.6 * p.scale })),
    ...scatter.birches.map((p) => ({ x: p.x, z: p.z, r: 0.35 * p.scale })),
  ]
  const segments: [number, number, number, number][] = []
  for (const path of layout.paths) {
    for (let i = 0; i < path.length - 1; i++) segments.push([path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]])
  }

  const canopyShade = (x: number, z: number) => {
    let k = 0
    for (const c of canopies) {
      const d = Math.hypot(x - c.x, z - c.z) / (c.r * 1.25)
      if (d < 1) k = Math.max(k, 1 - d * d)
    }
    return k
  }

  const pathWear = (x: number, z: number) => {
    let d = Math.hypot(x - layout.plaza.x, z - layout.plaza.z) - 0.55
    for (const [ax, az, bx, bz] of segments) d = Math.min(d, distToSegment(x, z, ax, az, bx, bz).d)
    for (const h of layout.houses) d = Math.min(d, Math.hypot(x - h.x, z - h.z) - Math.max(h.w, h.d) * 0.62)
    return 1 - smoothstep(0.05, 0.38, d)
  }

  return (x, z, y, slope, s) => {
    // Water bed, shores, channels.
    if (s.lakeT < 1.15 && y < W - 0.02) {
      out.copy(PALETTE.lakeShallow).lerp(PALETTE.lakeDeep, smoothstep(0.05, 0.6, W - y))
      return { color: out, grass: false }
    }
    if (s.outlet > 0.4 && y < W + 0.06) return { color: out.copy(PALETTE.pebble), grass: false }
    if (y < W + 0.12 && s.lakeT < 1.6) {
      out.copy(PALETTE.sand).lerp(PALETTE.lakeShallow, smoothstep(W + 0.06, W - 0.02, y) * 0.5)
      return { color: out, grass: false }
    }
    if (s.stream > 0.55) return { color: out.copy(PALETTE.streamBed), grass: false }

    // Rock: strata bands, light/dark variation, moss on gentler faces.
    if (s.mountain > 0.6 || slope > 0.36) {
      const v = t.noise(x * 0.35, z * 0.35)
      const band = Math.sin(y * 3.1 + t.noise(x * 0.6, z * 0.6) * 1.5)
      out.copy(PALETTE.rock)
      if (v > 0.25 || band > 0.6) out.lerp(PALETTE.rockLight, 0.7)
      else if (v < -0.35 || band < -0.7) out.lerp(PALETTE.rockDark, 0.7)
      if (y > 3.9) out.lerp(PALETTE.peak, smoothstep(3.9, 4.4, y))
      const moss = (1 - smoothstep(0.3, 0.55, slope)) * smoothstep(0.0, 0.4, t.noise(x * 0.8 + 3, z * 0.8)) * (1 - smoothstep(2.5, 3.6, y))
      out.lerp(MOSS, moss * 0.6)
      return { color: out, grass: false }
    }

    // Meadow.
    const big = smoothstep(-0.25, 0.6, t.noise(x * 0.16 + 40, z * 0.16))
    const mid = t.noise(x * 0.55 - 12, z * 0.55 + 7)
    out.copy(PALETTE.grass).lerp(PALETTE.grassLight, big * 0.75)
    out.multiplyScalar(1 + mid * 0.06)

    const highMeadow = smoothstep(ISLAND.baseHeight + 0.15, ISLAND.baseHeight + 0.5, y) * (1 - s.mountain)
    const rimDry = smoothstep(0.82, 0.97, s.edgeT)
    out.lerp(DRY, clamp(highMeadow * 0.45 + rimDry * 0.3 + smoothstep(0.35, 0.7, mid) * 0.25, 0, 0.7))

    const nearWater = 1 - smoothstep(1.2, 2.0, s.lakeT)
    out.lerp(LUSH, clamp(nearWater * 0.5 + s.stream * 0.4, 0, 0.6))

    if (s.mountain > 0.2) out.lerp(PALETTE.alpine, smoothstep(0.2, 0.6, s.mountain))
    out.lerp(PALETTE.grassDark, smoothstep(0.12, 0.3, slope) * 0.45)

    const shade = canopyShade(x, z)
    out.lerp(FOREST_FLOOR, shade * 0.75)

    const wear = pathWear(x, z)
    if (wear > 0) {
      tmp.copy(WORN).lerp(DIRT, smoothstep(0.45, 0.9, wear))
      out.lerp(tmp, wear)
    }
    return { color: out, grass: wear < 0.5 }
  }
}
