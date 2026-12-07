import Delaunator from 'delaunator'
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from 'three'
import { mulberry32, smoothstep } from '../../utils/math'
import { ISLAND } from '../terrain/config'
import type { Terrain } from '../terrain/terrain'

interface WaterVert {
  x: number
  y: number
  z: number
  depth: number
  fx: number
  fz: number
}

function toGeometry(tris: WaterVert[]) {
  const n = tris.length
  const pos = new Float32Array(n * 3)
  const depth = new Float32Array(n)
  const flow = new Float32Array(n * 2)
  tris.forEach((v, i) => {
    pos.set([v.x, v.y, v.z], i * 3)
    depth[i] = v.depth
    flow.set([v.fx, v.fz], i * 2)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('aDepth', new BufferAttribute(depth, 1))
  g.setAttribute('aFlow', new BufferAttribute(flow, 2))
  g.computeBoundingSphere()
  return g
}

/** Point where the outlet channel crosses the island rim, plus outward direction. */
export function waterfallLip(t: Terrain) {
  const [sx, sz] = t.outlet.start
  const [ex, ez] = t.outlet.end
  const len = Math.hypot(ex - sx, ez - sz)
  const dx = (ex - sx) / len
  const dz = (ez - sz) / len
  let x = sx
  let z = sz
  for (let s = 0; s <= len; s += 0.01) {
    x = sx + dx * s
    z = sz + dz * s
    if (t.sample(x, z).edgeT >= 1) break
  }
  return { x, z, dx, dz }
}

/** Lake + outlet channel surface at water level, triangulated over wet ground only. */
export function buildLake(t: Terrain) {
  const W = t.waterLevel
  const { lake } = ISLAND
  const rand = mulberry32(t.seed * 31 + 5)
  const lip = waterfallLip(t)
  const coords: number[] = []
  const step = 0.3

  const span = lake.radius * 1.7
  const minX = Math.min(lake.x - span, lip.x - 1)
  const maxX = Math.max(lake.x + span, lip.x + 1)
  const minZ = Math.min(lake.z - span, lip.z - 1)
  const maxZ = Math.max(lake.z + span, lip.z + 1)

  for (let z = minZ; z <= maxZ; z += step * 0.87) {
    for (let x = minX; x <= maxX; x += step) {
      const px = x + (rand() - 0.5) * step * 0.5
      const pz = z + (rand() - 0.5) * step * 0.5
      const s = t.sample(px, pz)
      if (s.edgeT >= 0.995) continue
      if (s.lakeT < 1.5 || s.outlet > 0.05) coords.push(px, pz)
    }
  }
  // Anchor the water edge exactly at the rim lip so it meets the waterfall.
  const px = -lip.dz
  const pz = lip.dx
  for (let k = -3; k <= 3; k++) coords.push(lip.x + px * k * 0.14, lip.z + pz * k * 0.14)

  const del = new Delaunator(Float64Array.from(coords))
  const verts: WaterVert[] = []
  const n = coords.length / 2
  for (let i = 0; i < n; i++) {
    const x = coords[i * 2]
    const z = coords[i * 2 + 1]
    const s = t.sample(x, z)
    // Gentle drift toward the outlet, fast inside the channel.
    const speed = 0.06 + 0.9 * s.outlet
    verts.push({ x, y: W, z, depth: W - s.h, fx: lip.dx * speed, fz: lip.dz * speed })
  }

  const out: WaterVert[] = []
  const tris = del.triangles
  for (let i = 0; i < tris.length; i += 3) {
    const a = verts[tris[i]]
    let b = verts[tris[i + 1]]
    let c = verts[tris[i + 2]]
    const cx = (a.x + b.x + c.x) / 3
    const cz = (a.z + b.z + c.z) / 3
    const s = t.sample(cx, cz)
    if (s.edgeT > 1.0) continue
    if (s.h > W + 0.08) continue // dry land
    if (s.lakeT > 1.45 && s.outlet < 0.1) continue
    // Make faces point up.
    const ux = b.x - a.x
    const uz = b.z - a.z
    const vx = c.x - a.x
    const vz = c.z - a.z
    if (uz * vx - ux * vz < 0) {
      const tmp = b
      b = c
      c = tmp
    }
    out.push(a, b, c)
  }
  return toGeometry(out)
}

/** Ribbon following the stream polyline, stepping down the mountain into the lake. */
export function buildStream(t: Terrain) {
  const W = t.waterLevel
  const curve = new CatmullRomCurve3(ISLAND.stream.map(([x, z]) => new Vector3(x, 0, z)))
  const N = 70
  const pts = curve.getSpacedPoints(N)
  const widthAt = (i: number) => 0.08 + 0.12 * smoothstep(0, N * 0.7, i)

  const rows: WaterVert[][] = []
  let prevY = Infinity
  for (let i = 0; i <= N; i++) {
    const p = pts[i]
    const tan = curve.getTangentAt(i / N)
    const nx = -tan.z
    const nz = tan.x
    let y = t.height(p.x, p.z) + 0.11
    y = Math.min(y, prevY - 0.002) // never flows uphill
    y = Math.max(y, W - 0.04)
    prevY = y
    const w = widthAt(i)
    const row: WaterVert[] = []
    for (const k of [-1, -0.35, 0.35, 1]) {
      const edge = Math.abs(k) === 1
      row.push({
        x: p.x + nx * w * k,
        y: y - (edge ? 0.0 : 0.02),
        z: p.z + nz * w * k,
        depth: edge ? 0.015 : 0.3 * smoothstep(0, 6, i),
        fx: tan.x * 0.8,
        fz: tan.z * 0.8,
      })
    }
    rows.push(row)
  }

  const out: WaterVert[] = []
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) {
      const a = rows[i][k]
      const b = rows[i][k + 1]
      const c = rows[i + 1][k]
      const d = rows[i + 1][k + 1]
      out.push(a, c, b, b, c, d)
    }
  }
  return toGeometry(out)
}

/** Parabolic sheet falling off the rim. uv.x across, uv.y along the fall (0 = lip). */
export function buildWaterfall(t: Terrain) {
  const W = t.waterLevel
  const lip = waterfallLip(t)
  const px = -lip.dz
  const pz = lip.dx
  const COLS = 6
  const ROWS = 32
  const T = 1.9
  const v0 = 1.1
  const g = 3.6
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= ROWS; j++) {
    const tau = (j / ROWS) * T
    const fx = lip.x + lip.dx * v0 * tau
    const fz = lip.z + lip.dz * v0 * tau
    const fy = W + 0.02 - 0.5 * g * tau * tau
    const width = 0.42 * (1 + 0.5 * (tau / T))
    for (let i = 0; i <= COLS; i++) {
      const k = i / COLS - 0.5
      pos.push(fx + px * width * 2 * k, fy, fz + pz * width * 2 * k)
      uv.push(i / COLS, j / ROWS)
    }
  }
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const a = j * (COLS + 1) + i
      const b = a + 1
      const c = a + COLS + 1
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  const bottom = new Vector3(lip.x + lip.dx * v0 * T, W - 0.5 * g * T * T, lip.z + lip.dz * v0 * T)
  return { geometry: geo, lip, bottom }
}
