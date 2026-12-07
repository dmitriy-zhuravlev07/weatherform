import Delaunator from 'delaunator'
import { Color, IcosahedronGeometry, Vector3 } from 'three'
import { FlatMeshBuilder, type V3 } from '../../geo/FlatMeshBuilder'
import { TAU, clamp, lerp, mulberry32, smoothstep } from '../../utils/math'
import { PALETTE } from '../palette'
import { ISLAND } from './config'
import type { Terrain } from './terrain'
import type { GroundColorer } from './groundColor'

/** Number of rim vertices — shared by the top surface and the wall so they meet exactly. */
const RIM = 128
const GRID = 0.35

const _c = new Color()

function shade(base: Color, rand: () => number, amount = 0.07) {
  return _c.copy(base).multiplyScalar(1 - amount / 2 + rand() * amount)
}

function mix(a: Color, b: Color, t: number) {
  return _c.copy(a).lerp(b, clamp(t, 0, 1))
}

// ─── Top surface ────────────────────────────────────────────────────────────

function buildTop(t: Terrain, rand: () => number, ground: GroundColorer) {
  const { radiusX: rx, radiusZ: rz } = ISLAND
  const coords: number[] = []

  for (let i = 0; i < RIM; i++) {
    const [x, z] = t.rimPoint((i / RIM) * TAU)
    coords.push(x, z)
  }

  // Jittered hex grid inside the rim.
  const rowH = GRID * 0.866
  let row = 0
  for (let z = -rz - 1; z <= rz + 1; z += rowH, row++) {
    const off = row % 2 ? GRID / 2 : 0
    for (let x = -rx - 1; x <= rx + 1; x += GRID) {
      const px = x + off + (rand() - 0.5) * GRID * 0.55
      const pz = z + (rand() - 0.5) * GRID * 0.55
      const s = t.sample(px, pz)
      if (s.edgeT >= 0.965) continue
      coords.push(px, pz)
      // Extra points along shorelines and channels → smoother water edges.
      const nearShore = Math.abs(s.lakeT - 1) < 0.3 || s.stream > 0.2 || s.outlet > 0.2
      if (nearShore) {
        const qx = px + GRID * (0.3 + rand() * 0.2)
        const qz = pz + rowH * (0.3 + rand() * 0.2)
        if (t.sample(qx, qz).edgeT < 0.965) coords.push(qx, qz)
      }
    }
  }

  const del = new Delaunator(Float64Array.from(coords))

  const n = coords.length / 2
  const verts: V3[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const x = coords[i * 2]
    const z = coords[i * 2 + 1]
    verts[i] = { x, y: t.height(x, z), z }
  }

  const mb = new FlatMeshBuilder()
  const tris = del.triangles
  let rimEdges = 0
  for (let i = 0; i < tris.length; i += 3) {
    const ia = tris[i]
    const ib = tris[i + 1]
    const ic = tris[i + 2]
    let a = verts[ia]
    let b = verts[ib]
    const c = verts[ic]
    // Concave coves: drop triangles that bridge outside the outline.
    if (t.sample((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3).edgeT > 1) continue
    if (import.meta.env.DEV) {
      for (const [p, q] of [[ia, ib], [ib, ic], [ic, ia]]) {
        if (p < RIM && q < RIM && (Math.abs(p - q) === 1 || Math.abs(p - q) === RIM - 1)) rimEdges++
      }
    }
    const nrm = FlatMeshBuilder.normal(a, b, c)
    if (nrm.y < 0) {
      const tmp = a
      a = b
      b = tmp
      nrm.negate()
    }
    const cx = (a.x + b.x + c.x) / 3
    const cz = (a.z + b.z + c.z) / 3
    const cy = (a.y + b.y + c.y) / 3
    const g = ground(cx, cz, cy, 1 - nrm.y, t.sample(cx, cz))
    mb.tri(a, b, c, shade(g.color, rand, 0.06), g.grass ? 1 : 0)
  }
  if (import.meta.env.DEV && rimEdges !== RIM) {
    console.warn(`[island] rim edges ${rimEdges} / ${RIM} — gaps between top and wall`)
  }
  return mb.build('aGrass')
}

// ─── Wall & underside ───────────────────────────────────────────────────────

type RingV = V3 & { th: number }

function stitch(upper: RingV[], lower: RingV[], emit: (a: V3, b: V3, c: V3) => void) {
  const nU = upper.length
  const nL = lower.length
  if (nL === 1) {
    for (let i = 0; i < nU; i++) emit(upper[i], upper[(i + 1) % nU], lower[0])
    return
  }
  const angU = (i: number) => upper[i % nU].th + Math.floor(i / nU) * TAU
  const angL = (j: number) => lower[j % nL].th + Math.floor(j / nL) * TAU
  let i = 0
  let j = 0
  while (i < nU || j < nL) {
    const advanceUpper = j >= nL || (i < nU && angU(i + 1) <= angL(j + 1))
    if (advanceUpper) {
      emit(upper[i % nU], upper[(i + 1) % nU], lower[j % nL])
      i++
    } else {
      emit(upper[i % nU], lower[(j + 1) % nL], lower[j % nL])
      j++
    }
  }
}

interface RingSpec {
  count: number
  scale: number
  /** y for a vertex given the rim height above it. */
  y: (h: number) => number
  jitter: number
}

function buildWall(t: Terrain, rand: () => number) {
  const rimH = (th: number) => {
    const [x, z] = t.rimPoint(th)
    return t.height(x, z)
  }

  const specs: RingSpec[] = [
    { count: RIM, scale: 1.0, y: (h) => h - 0.12 - rand() * 0.1, jitter: 0 },
    { count: RIM, scale: 0.985, y: (h) => h - 0.45 - rand() * 0.25, jitter: 0.06 },
    { count: 64, scale: 0.968, y: (h) => lerp(h - 0.5, -0.55, 0.5), jitter: 0.12 },
    { count: 64, scale: 0.94, y: (h) => Math.min(-0.6, lerp(h - 0.5, -0.55, 0.5) - 0.2), jitter: 0.15 },
    { count: 56, scale: 0.86, y: () => -1.5, jitter: 0.5 },
    { count: 46, scale: 0.74, y: () => -2.5, jitter: 0.6 },
    { count: 36, scale: 0.6, y: () => -3.6, jitter: 0.7 },
    { count: 26, scale: 0.44, y: () => -4.8, jitter: 0.7 },
    { count: 16, scale: 0.28, y: () => -6.0, jitter: 0.6 },
    { count: 8, scale: 0.13, y: () => -7.1, jitter: 0.4 },
  ]

  const rings: RingV[][] = []

  // Ring 0 = exact rim of the top surface.
  const top: RingV[] = []
  for (let i = 0; i < RIM; i++) {
    const th = (i / RIM) * TAU
    const [x, z] = t.rimPoint(th)
    top.push({ x, y: t.height(x, z), z, th })
  }
  rings.push(top)

  specs.forEach((spec, level) => {
    const ring: RingV[] = []
    const shift = smoothstep(2, 8, level) // lower rings drift off-center a little
    for (let k = 0; k < spec.count; k++) {
      const th = spec.count === RIM ? (k / RIM) * TAU : ((k + rand() * 0.4) / spec.count) * TAU
      const radial =
        1 +
        spec.jitter * 0.3 * t.noise(Math.cos(th) * 1.6 + level * 3.1, Math.sin(th) * 1.6) +
        spec.jitter * 0.12 * (rand() - 0.5)
      const [x, z] = t.rimPoint(th, spec.scale * (spec.jitter ? radial : 1))
      const y = spec.y(rimH(th)) + (rand() - 0.5) * spec.jitter
      ring.push({ x: x + shift * 0.5, y, z: z - shift * 0.35, th })
    }
    rings.push(ring)
  })

  const tip: RingV = { x: 0.6, y: -8.4, z: -0.5, th: 0 }
  rings.push([tip])

  const mb = new FlatMeshBuilder()
  for (let r = 0; r < rings.length - 1; r++) {
    stitch(rings[r], rings[r + 1], (a, b, c) => {
      const cy = (a.y + b.y + c.y) / 3
      const topH = Math.max(a.y, b.y, c.y)
      let color: Color
      if (r === 0) color = topH > 1.9 ? PALETTE.rock : PALETTE.lip
      else if (r === 1) color = topH > 2.3 ? PALETTE.cliff : PALETTE.soil
      else if (r === 2) color = cy > 0.4 ? PALETTE.cliff : PALETTE.soilDark
      else {
        const depth = smoothstep(-0.6, -7.5, cy)
        const strata = Math.sin(cy * 2.3 + t.noise(a.x * 0.3, a.z * 0.3) * 1.2) > 0.55 ? 0.9 : 1
        color = mix(PALETTE.under, PALETTE.underDark, depth).multiplyScalar(strata)
      }
      mb.tri(a, b, c, shade(color, rand, 0.1), 0, { x: 0.3, y: cy + 0.6, z: -0.2 })
    })
  }
  return mb.build()
}

// ─── Floating debris ────────────────────────────────────────────────────────

function buildDebris(rand: () => number) {
  const mb = new FlatMeshBuilder()
  const rocks = [
    { p: new Vector3(10.6, -2.2, 3.2), s: 0.75 },
    { p: new Vector3(-9.8, -3.4, -4.0), s: 1.0 },
    { p: new Vector3(-6.0, -5.2, 7.4), s: 0.55 },
    { p: new Vector3(4.2, -6.4, -7.6), s: 0.45 },
  ]
  for (const r of rocks) {
    const g = new IcosahedronGeometry(1, 0) // polyhedra are already non-indexed
    const pos = g.attributes.position
    // Jitter shared corners consistently by keying on rounded position.
    const offsets = new Map<string, [number, number, number]>()
    const v: V3[] = []
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
      if (!offsets.has(key)) offsets.set(key, [rand() * 0.35, rand() * 0.35, rand() * 0.35])
      const o = offsets.get(key)!
      const stretchY = y > 0 ? 0.55 : 1.15 // flat top, pointy bottom
      v.push({
        x: r.p.x + (x + o[0] - 0.17) * r.s,
        y: r.p.y + (y * stretchY + o[1] - 0.17) * r.s,
        z: r.p.z + (z + o[2] - 0.17) * r.s,
      })
    }
    for (let i = 0; i < v.length; i += 3) {
      const cy = (v[i].y + v[i + 1].y + v[i + 2].y) / 3
      const isTop = FlatMeshBuilder.normal(v[i], v[i + 1], v[i + 2]).y > 0.6 && cy > r.p.y
      mb.tri(v[i], v[i + 1], v[i + 2], shade(isTop ? PALETTE.grass : PALETTE.under, rand, 0.12))
    }
    g.dispose()
  }
  return mb.build()
}

export function buildIsland(t: Terrain, ground: GroundColorer) {
  const rand = mulberry32(t.seed * 7919 + 13)
  return {
    top: buildTop(t, rand, ground),
    wall: buildWall(t, rand),
    debris: buildDebris(rand),
  }
}
