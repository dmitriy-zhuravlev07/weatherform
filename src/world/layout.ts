import { distToSegment, mulberry32 } from '../utils/math'
import { ISLAND } from './terrain/config'
import type { Terrain } from './terrain/terrain'

export interface HouseSpec {
  x: number
  z: number
  y: number
  /** Rotation around Y; local +Z (front door) faces this way. */
  rot: number
  w: number
  d: number
  wallH: number
  roofH: number
  wall: string
  roof: string
  chimney: boolean
  seed: number
}

export interface Circle {
  x: number
  z: number
  r: number
}

export interface Layout {
  houses: HouseSpec[]
  plaza: { x: number; z: number }
  well: { x: number; z: number; y: number }
  dock: { x0: number; z0: number; x1: number; z1: number; dx: number; dz: number }
  boat: { x: number; z: number; rot: number }
  windmill: { x: number; z: number; y: number }
  lamps: { x: number; z: number; y: number }[]
  paths: [number, number][][]
  /** Footprints that vegetation must avoid. */
  occupied: Circle[]
}

const WALLS = ['#f4ead9', '#ead8bb', '#f7f2e8', '#dcc6a6', '#f0e2cc']
const ROOFS = ['#c65a43', '#5f6f88', '#a74c3c', '#7e5c47', '#d27d45', '#6b7d63']

/** Hand-tuned spots around the village terrace (offsets from the village center). */
const HOUSE_SPOTS: [number, number, number][] = [
  // dx, dz, size
  [0.9, -1.25, 1.0],
  [-0.6, -1.55, 0.9],
  [1.05, 0.95, 0.95],
  [-0.45, 1.05, 1.1],
  [-1.75, -0.2, 0.9],
  [0.25, 2.3, 0.85],
]

export function computeLayout(t: Terrain): Layout {
  const rand = mulberry32(t.seed * 101 + 3)
  const { village, lake } = ISLAND
  const W = t.waterLevel
  const occupied: Circle[] = []
  const plaza = { x: village.x + 0.15, z: village.z - 0.05 }

  // Dock: from the village toward the lake center, starting where the ground meets water.
  const ldx = lake.x - plaza.x
  const ldz = lake.z - plaza.z
  const llen = Math.hypot(ldx, ldz)
  const dx = ldx / llen
  const dz = ldz / llen
  let s = 0
  while (s < llen && t.height(plaza.x + dx * s, plaza.z + dz * s) > W + 0.06) s += 0.03
  const x0 = plaza.x + dx * (s - 0.35)
  const z0 = plaza.z + dz * (s - 0.35)
  const dock = { x0, z0, x1: x0 + dx * 1.7, z1: z0 + dz * 1.7, dx, dz }
  // Boat moored alongside the dock end.
  const boat = { x: dock.x1 - dx * 0.35 - dz * 0.42, z: dock.z1 - dz * 0.35 + dx * 0.42, rot: Math.atan2(dx, dz) + 0.25 }

  const houses: HouseSpec[] = []
  for (const [hx, hz, size] of HOUSE_SPOTS) {
    const x = village.x + hx
    const z = village.z + hz
    const sm = t.sample(x, z)
    if (sm.lakeT < 1.3) continue
    // Face the plaza, with a little irregularity.
    const rot = Math.atan2(plaza.x - x, plaza.z - z) + (rand() - 0.5) * 0.5
    const w = (0.85 + rand() * 0.25) * size
    const d = (0.68 + rand() * 0.15) * size
    // Sit on the lowest corner so no floating foundations.
    let y = Infinity
    for (const [cx, cz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]]) {
      const c = Math.cos(rot)
      const sn = Math.sin(rot)
      y = Math.min(y, t.height(x + cx * c + cz * sn, z - cx * sn + cz * c))
    }
    houses.push({
      x,
      z,
      y: y - 0.02,
      rot,
      w,
      d,
      wallH: (0.48 + rand() * 0.2) * size * (rand() < 0.3 ? 1.35 : 1),
      roofH: (0.34 + rand() * 0.12) * size,
      wall: WALLS[Math.floor(rand() * WALLS.length)],
      roof: ROOFS[houses.length % ROOFS.length],
      chimney: rand() < 0.75,
      seed: Math.floor(rand() * 1e6),
    })
    occupied.push({ x, z, r: Math.max(w, d) * 0.85 + 0.25 })
  }

  const well = { x: plaza.x, z: plaza.z, y: t.height(plaza.x, plaza.z) }
  occupied.push({ x: well.x, z: well.z, r: 0.6 })

  // Paths: each door → plaza, plaza → dock.
  const paths: [number, number][][] = []
  for (const h of houses) {
    const door: [number, number] = [h.x + Math.sin(h.rot) * (h.d / 2 + 0.15), h.z + Math.cos(h.rot) * (h.d / 2 + 0.15)]
    paths.push([door, [plaza.x + (door[0] - plaza.x) * 0.25, plaza.z + (door[1] - plaza.z) * 0.25]])
  }
  paths.push([
    [plaza.x + dx * 0.45, plaza.z + dz * 0.45],
    [x0, z0],
  ])
  for (const p of paths) for (const [px, pz] of p) occupied.push({ x: px, z: pz, r: 0.3 })
  occupied.push({ x: (plaza.x + x0) / 2, z: (plaza.z + z0) / 2, r: 0.45 })
  occupied.push({ x: dock.x0, z: dock.z0, r: 0.5 })

  const lamps = [
    { x: x0 - dz * 0.28 - dx * 0.1, z: z0 + dx * 0.28 - dz * 0.1 },
    { x: plaza.x + 0.55, z: plaza.z + 0.5 },
    { x: plaza.x - 0.6, z: plaza.z - 0.45 },
  ].map((l) => ({ ...l, y: t.height(l.x, l.z) }))
  for (const l of lamps) occupied.push({ x: l.x, z: l.z, r: 0.25 })

  // Windmill on the western rise.
  const wm = { x: village.x - 2.9, z: village.z - 2.4 }
  const windmill = { ...wm, y: t.height(wm.x, wm.z) }
  occupied.push({ x: wm.x, z: wm.z, r: 0.9 })

  return { houses, plaza, well, dock, boat, windmill, lamps, paths, occupied }
}

/** True if the point is on a village path or the plaza. */
export function onPath(layout: Layout, x: number, z: number, pad = 0.16) {
  if (Math.hypot(x - layout.plaza.x, z - layout.plaza.z) < 0.6 + pad) return true
  for (const p of layout.paths) {
    for (let i = 0; i < p.length - 1; i++) {
      if (distToSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]).d < pad) return true
    }
  }
  return false
}

export function isOccupied(layout: Layout, x: number, z: number, pad = 0) {
  for (const c of layout.occupied) {
    if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true
  }
  return false
}
