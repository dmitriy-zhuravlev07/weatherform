import { ISLAND } from '../terrain/config'
import type { Terrain } from '../terrain/terrain'
import { isOccupied, onPath, type Layout } from '../layout'
import { distToPolyline, mulberry32, smoothstep } from '../../utils/math'

export interface Placement {
  x: number
  y: number
  z: number
  rot: number
  scale: number
  variant: number
}

export interface Scatter {
  conifers: Placement[]
  roundTrees: Placement[]
  birches: Placement[]
  bushes: Placement[]
  rocks: Placement[]
  grass: Placement[]
  flowers: Placement[]
  stones: Placement[]
  ferns: Placement[]
  reeds: Placement[]
  lilies: Placement[]
  logs: Placement[]
  stumps: Placement[]
  mushrooms: Placement[]
  pebbles: Placement[]
}

function slopeAt(t: Terrain, x: number, z: number) {
  const e = 0.2
  const gx = (t.height(x + e, z) - t.height(x - e, z)) / (2 * e)
  const gz = (t.height(x, z + e) - t.height(x, z - e)) / (2 * e)
  return Math.hypot(gx, gz)
}

/**
 * Deterministic placement of all vegetation and props on the island.
 * Uses rejection sampling with per-kind rules and minimum spacing.
 */
export function computeScatter(t: Terrain, layout: Layout): Scatter {
  const rand = mulberry32(t.seed * 7 + 211)
  const { radiusX: rx, radiusZ: rz } = ISLAND
  const W = t.waterLevel
  const placed: { x: number; z: number; r: number }[] = []

  const free = (x: number, z: number, r: number) => {
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false
    return true
  }

  const forest = (x: number, z: number) => t.noise(x * 0.17 + 50, z * 0.17 - 20)
  const make = (x: number, y: number, z: number, scale: [number, number], variants: number): Placement => ({
    x,
    y,
    z,
    rot: rand() * Math.PI * 2,
    scale: scale[0] + rand() * (scale[1] - scale[0]),
    variant: Math.floor(rand() * variants),
  })

  type Rule = (x: number, z: number) => number // acceptance probability 0..1

  const sampleKind = (count: number, spacing: number, rule: Rule, variants: number, scale: [number, number], tries = 4000) => {
    const out: Placement[] = []
    for (let i = 0; i < tries && out.length < count; i++) {
      const x = (rand() * 2 - 1) * rx
      const z = (rand() * 2 - 1) * rz
      const s = t.sample(x, z)
      if (s.edgeT > 0.92 || s.lakeT < 1.28 || s.stream > 0.15 || s.outlet > 0.05) continue
      if (isOccupied(layout, x, z, spacing * 0.5) || onPath(layout, x, z, 0.3)) continue
      if (rand() > rule(x, z)) continue
      if (!free(x, z, spacing)) continue
      placed.push({ x, z, r: spacing * 0.5 })
      out.push(make(x, s.h - 0.03, z, scale, variants))
    }
    return out
  }

  const conifers = sampleKind(26, 0.62, (x, z) => {
    const s = t.sample(x, z)
    if (s.mountain > 0.75 || slopeAt(t, x, z) > 0.75) return 0
    const north = smoothstep(1, -3, z)
    return Math.max(smoothstep(0.08, 0.35, s.mountain) * 0.9, north * 0.5) * (0.4 + 0.6 * smoothstep(-0.3, 0.3, forest(x, z)))
  }, 3, [0.8, 1.35])

  const roundTrees = sampleKind(17, 0.75, (x, z) => {
    const s = t.sample(x, z)
    if (s.mountain > 0.25 || slopeAt(t, x, z) > 0.5) return 0
    return 0.15 + 0.85 * smoothstep(-0.1, 0.4, forest(x, z))
  }, 3, [0.8, 1.3])

  const birches = sampleKind(9, 0.55, (x, z) => {
    const s = t.sample(x, z)
    if (s.mountain > 0.3) return 0
    return s.lakeT < 1.9 ? 0.9 : 0.25
  }, 2, [0.85, 1.15])

  const bushes = sampleKind(30, 0.4, (x, z) => {
    const s = t.sample(x, z)
    if (s.mountain > 0.6) return 0
    return 0.3 + 0.7 * smoothstep(-0.2, 0.3, forest(x, z))
  }, 3, [0.75, 1.3])

  const rocks = sampleKind(34, 0.4, (x, z) => {
    const s = t.sample(x, z)
    const foot = smoothstep(0.1, 0.4, s.mountain) * (1 - smoothstep(0.7, 0.95, s.mountain))
    const shore = 1 - smoothstep(1.28, 1.6, s.lakeT)
    const rim = smoothstep(0.8, 0.9, s.edgeT)
    return Math.max(foot, shore * 0.6, rim * 0.5)
  }, 4, [0.5, 1.7])

  const trees = [...conifers, ...roundTrees, ...birches]
  const nearTree = (x: number, z: number, r: number) => {
    let best = Infinity
    for (const tr of trees) best = Math.min(best, Math.hypot(tr.x - x, tr.z - z))
    return best < r
  }

  // Small stuff ignores the big-object spacing list but still avoids water, steep rock and props.
  const small = (count: number, rule: Rule, variants: number, scale: [number, number], maxMountain = 0.55) => {
    const out: Placement[] = []
    for (let i = 0; i < count * 6 && out.length < count; i++) {
      const x = (rand() * 2 - 1) * rx
      const z = (rand() * 2 - 1) * rz
      const s = t.sample(x, z)
      if (s.edgeT > 0.96 || s.lakeT < 1.18 || s.stream > 0.3 || s.outlet > 0.2 || s.mountain > maxMountain) continue
      if (slopeAt(t, x, z) > 0.6) continue
      if (isOccupied(layout, x, z) || onPath(layout, x, z)) continue
      if (rand() > rule(x, z)) continue
      out.push(make(x, s.h - 0.02, z, scale, variants))
    }
    return out
  }

  const grass = small(
    4600,
    (x, z) => {
      const clump = smoothstep(-0.5, 0.25, t.noise(x * 0.5 + 9, z * 0.5))
      const edge = nearTree(x, z, 0.9) ? 0.25 : 0
      const shore = 1 - smoothstep(1.2, 1.6, t.sample(x, z).lakeT)
      return Math.min(1, 0.3 + 0.6 * clump + edge + shore * 0.4)
    },
    4,
    [0.65, 1.35],
    0.7,
  )
  const flowers = small(220, (x, z) => smoothstep(0.1, 0.5, t.noise(x * 0.33 - 30, z * 0.33 + 12)), 5, [0.8, 1.2])

  // Ferns & mushrooms gather around tree bases.
  const aroundTrees = (count: number, rMin: number, rMax: number, scale: [number, number], variants: number) => {
    const out: Placement[] = []
    for (let i = 0; i < count * 5 && out.length < count; i++) {
      const tr = trees[Math.floor(rand() * trees.length)]
      if (!tr) break
      const a = rand() * Math.PI * 2
      const d = rMin + rand() * (rMax - rMin)
      const x = tr.x + Math.cos(a) * d
      const z = tr.z + Math.sin(a) * d
      const s = t.sample(x, z)
      if (s.edgeT > 0.95 || s.lakeT < 1.2 || s.stream > 0.3 || isOccupied(layout, x, z) || onPath(layout, x, z)) continue
      out.push(make(x, s.h - 0.02, z, scale, variants))
    }
    return out
  }
  const ferns = aroundTrees(130, 0.2, 0.75, [0.7, 1.3], 2)
  const mushrooms = aroundTrees(34, 0.15, 0.5, [0.7, 1.4], 2)

  // Reeds in the shallow margin of the lake, avoiding the dock and the outlet.
  const reeds: Placement[] = []
  const lilies: Placement[] = []
  const { lake } = ISLAND
  const dockMid = { x: (layout.dock.x0 + layout.dock.x1) / 2, z: (layout.dock.z0 + layout.dock.z1) / 2 }
  for (let i = 0; i < 3000 && (reeds.length < 55 || lilies.length < 24); i++) {
    const a = rand() * Math.PI * 2
    const d = rand() * lake.radius * 1.35
    const x = lake.x + Math.cos(a) * d
    const z = lake.z + Math.sin(a) * d
    const s = t.sample(x, z)
    const depth = W - s.h
    if (s.outlet > 0.05 || Math.hypot(x - dockMid.x, z - dockMid.z) < 1.2) continue
    if (distToPolyline(x, z, ISLAND.stream).d < 0.5) continue
    if (reeds.length < 55 && depth > -0.03 && depth < 0.14 && smoothstep(-0.3, 0.2, t.noise(x * 0.9, z * 0.9)) > rand()) {
      reeds.push(make(x, s.h - 0.02, z, [0.7, 1.3], 2))
    } else if (lilies.length < 24 && depth > 0.3 && s.lakeT < 0.85 && t.noise(x * 0.6 + 5, z * 0.6) > 0.1) {
      lilies.push(make(x, W + 0.012, z, [0.7, 1.3], 3))
    }
  }

  // A few fallen logs and stumps in the woods.
  const woods = (count: number, scale: [number, number], variants: number) =>
    small(count, (x, z) => (nearTree(x, z, 1.1) && forest(x, z) > 0 ? 1 : 0.02), variants, scale)
  const logs = woods(5, [0.8, 1.2], 2)
  const stumps = woods(7, [0.8, 1.2], 2)

  // Pebbles on beaches and along the stream.
  const pebbles: Placement[] = []
  for (let i = 0; i < 4000 && pebbles.length < 110; i++) {
    const x = (rand() * 2 - 1) * rx
    const z = (rand() * 2 - 1) * rz
    const s = t.sample(x, z)
    const beach = s.lakeT > 1.0 && s.lakeT < 1.4 && s.h > W - 0.02
    const bank = s.stream > 0.2 && s.stream < 0.7
    if (!(beach || bank) || isOccupied(layout, x, z) || onPath(layout, x, z, 0.1)) continue
    pebbles.push(make(x, s.h - 0.01, z, [0.15, 0.4], 4))
  }

  // Stepping stones along village paths.
  const stones: Placement[] = []
  for (const path of layout.paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i]
      const [bx, bz] = path[i + 1]
      const len = Math.hypot(bx - ax, bz - az)
      const n = Math.max(2, Math.round(len / 0.17))
      for (let k = 0; k <= n; k++) {
        const f = k / n
        const x = ax + (bx - ax) * f + (rand() - 0.5) * 0.08
        const z = az + (bz - az) * f + (rand() - 0.5) * 0.08
        stones.push({ x, y: t.height(x, z) - 0.005, z, rot: rand() * 6.28, scale: 0.75 + rand() * 0.5, variant: 0 })
      }
    }
  }

  return { conifers, roundTrees, birches, bushes, rocks, grass, flowers, stones, ferns, reeds, lilies, logs, stumps, mushrooms, pebbles }
}
