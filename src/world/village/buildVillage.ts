import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
import { FlatMeshBuilder, type V3 } from '../../geo/FlatMeshBuilder'
import { mulberry32 } from '../../utils/math'
import type { HouseSpec, Layout } from '../layout'
import type { Terrain } from '../terrain/terrain'

const C = (hex: string) => new Color(hex)
const COL = {
  stone: C('#a59d90'),
  stoneDark: C('#8c8478'),
  door: C('#7a5236'),
  frame: C('#f7f3ea'),
  chimney: C('#9b8f84'),
  wood: C('#a57b52'),
  woodDark: C('#7d5a3b'),
  post: C('#4f443b'),
  millWall: C('#efe4d0'),
  millRoof: C('#9c4a3a'),
  sail: C('#f3ece0'),
  waterDark: C('#2d4f5c'),
  leaf: C('#5f8a46'),
  log: C('#8a6342'),
  logEnd: C('#c9a47a'),
  rail: C('#5c4433'),
}

/** Shutter / trim accents, one per house. */
const ACCENTS = ['#4f6d7a', '#6b8f5e', '#8a5a44', '#3f5a7a', '#7a6a4f', '#5b7b8c'].map(C)
const FLOWERS = ['#e0525a', '#f2a541', '#e86fa0', '#f4e1a1', '#b06ad8'].map(C)

const _m = new Matrix4()
const _q = new Quaternion()
const _e = new Euler()
const _v = new Vector3()

/** Local transform helper: parent * T(px,py,pz) * R(rx,ry,rz) * S(sx,sy,sz). */
function local(parent: Matrix4, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz)
  _q.setFromEuler(_e)
  return new Matrix4().copy(parent).multiply(_m.compose(_v.set(px, py, pz), _q, new Vector3(sx, sy, sz)))
}

function xf(m: Matrix4, x: number, y: number, z: number): V3 {
  const v = new Vector3(x, y, z).applyMatrix4(m)
  return { x: v.x, y: v.y, z: v.z }
}

/** Gable roof: ridge along local X, slopes facing ±Z, eaves at y=0. Gable ends use the wall color. */
function addRoof(mb: FlatMeshBuilder, m: Matrix4, w: number, d: number, h: number, o: number, roof: Color, wall: Color) {
  const xL = -w / 2 - o
  const xR = w / 2 + o
  const zF = d / 2 + o
  const zB = -zF
  const thick = 0.035
  // Top surfaces.
  mb.quad(xf(m, xL, 0, zF), xf(m, xR, 0, zF), xf(m, xR, h, 0), xf(m, xL, h, 0), roof)
  mb.quad(xf(m, xR, 0, zB), xf(m, xL, 0, zB), xf(m, xL, h, 0), xf(m, xR, h, 0), roof)
  // Eave edges (thickness) so the roof reads as a slab.
  const dark = roof.clone().multiplyScalar(0.75)
  mb.quad(xf(m, xL, -thick, zF), xf(m, xR, -thick, zF), xf(m, xR, 0, zF), xf(m, xL, 0, zF), dark)
  mb.quad(xf(m, xR, -thick, zB), xf(m, xL, -thick, zB), xf(m, xL, 0, zB), xf(m, xR, 0, zB), dark)
  // Tile courses (thin raised strips) and a ridge cap, so roofs read as built, not folded paper.
  const L = Math.hypot(h, zF)
  const ang = Math.atan2(h, zF)
  const courses = Math.max(2, Math.round(L / 0.16))
  const course = roof.clone().multiplyScalar(0.86)
  for (const side of [1, -1]) {
    for (let k = 1; k < courses; k++) {
      const f = k / courses
      const z = side * zF * (1 - f)
      const y = h * f
      // Nudge out along the slope normal.
      const nz = (side * h) / L
      const ny = zF / L
      addBox(mb, local(m, 0, y + ny * 0.012, z + nz * 0.012, side * ang, 0, 0), xR - xL, 0.012, 0.035, course)
    }
  }
  addBox(mb, local(m, 0, h + 0.012, 0), xR - xL + 0.02, 0.04, 0.06, roof.clone().multiplyScalar(0.62))

  // Gable walls, set back to the wall plane.
  const yEdge = h * (1 - d / 2 / zF)
  for (const [x, sgn] of [
    [-w / 2, -1],
    [w / 2, 1],
  ] as const) {
    const p0 = xf(m, x, 0, -d / 2)
    const p1 = xf(m, x, 0, d / 2)
    const p2 = xf(m, x, yEdge, d / 2)
    const p3 = xf(m, x, h, 0)
    const p4 = xf(m, x, yEdge, -d / 2)
    if (sgn > 0) {
      mb.tri(p0, p3, p1, wall)
      mb.tri(p1, p3, p2, wall)
      mb.tri(p0, p4, p3, wall)
    } else {
      mb.tri(p0, p1, p3, wall)
      mb.tri(p1, p2, p3, wall)
      mb.tri(p0, p3, p4, wall)
    }
  }
}

function addBox(mb: FlatMeshBuilder, m: Matrix4, w: number, h: number, d: number, color: Color, extra = 0) {
  const g = new BoxGeometry(w, h, d)
  mb.addGeometry(g, m, color, extra)
  g.dispose()
}

function addCyl(mb: FlatMeshBuilder, m: Matrix4, rt: number, rb: number, h: number, seg: number, color: Color) {
  const g = new CylinderGeometry(rt, rb, h, seg)
  mb.addGeometry(g, m, color)
  g.dispose()
}

interface Built {
  body: FlatMeshBuilder
  glow: FlatMeshBuilder
  chimneys: Vector3[]
}

function buildHouse(h: HouseSpec, out: Built) {
  const rand = mulberry32(h.seed)
  const wall = C(h.wall)
  const roof = C(h.roof)
  const accent = ACCENTS[h.seed % ACCENTS.length]
  const base = new Matrix4().compose(new Vector3(h.x, h.y, h.z), new Quaternion().setFromEuler(new Euler(0, h.rot, 0)), new Vector3(1, 1, 1))
  const { body, glow } = out
  const floor = 0.06
  const twoStorey = h.wallH > 0.75

  // Stone footing, walls, timber corner posts.
  addBox(body, local(base, 0, -0.2, 0), h.w + 0.06, 0.52, h.d + 0.06, COL.stone)
  addBox(body, local(base, 0, 0.04, 0), h.w + 0.09, 0.05, h.d + 0.09, COL.stoneDark)
  addBox(body, local(base, 0, floor + h.wallH / 2, 0), h.w, h.wallH, h.d, wall)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      addBox(body, local(base, sx * (h.w / 2), floor + h.wallH / 2, sz * (h.d / 2)), 0.055, h.wallH, 0.055, COL.woodDark)

  // Half-timbering: a storey beam (two-storey houses) and a beam under the eaves, all round.
  const beams = twoStorey ? [floor + h.wallH * 0.5, floor + h.wallH - 0.03] : [floor + h.wallH - 0.03]
  for (const by of beams) {
    addBox(body, local(base, 0, by, h.d / 2 + 0.006), h.w + 0.02, 0.04, 0.025, COL.woodDark)
    addBox(body, local(base, 0, by, -h.d / 2 - 0.006), h.w + 0.02, 0.04, 0.025, COL.woodDark)
    addBox(body, local(base, h.w / 2 + 0.006, by, 0), 0.025, 0.04, h.d + 0.02, COL.woodDark)
    addBox(body, local(base, -h.w / 2 - 0.006, by, 0), 0.025, 0.04, h.d + 0.02, COL.woodDark)
  }
  // Diagonal braces on the upper front of two-storey houses.
  if (twoStorey) {
    const y0 = floor + h.wallH * 0.5
    const hh = h.wallH * 0.5 - 0.03
    for (const s of [-1, 1]) {
      const x = s * (h.w / 2 - 0.16)
      addBox(body, local(base, x, y0 + hh / 2, h.d / 2 + 0.008, 0, 0, s * Math.atan2(0.26, hh)), 0.03, Math.hypot(0.26, hh), 0.02, COL.woodDark)
    }
  }

  addRoof(body, local(base, 0, floor + h.wallH, 0), h.w, h.d, h.roofH, 0.09, roof, wall)

  // Door with frame, step and a little gabled canopy.
  const doorX = (rand() - 0.5) * h.w * 0.3
  const fz = h.d / 2
  addBox(body, local(base, doorX, floor + 0.16, fz + 0.012), 0.18, 0.32, 0.03, COL.door)
  addBox(body, local(base, doorX, floor + 0.16, fz + 0.018), 0.012, 0.3, 0.03, COL.woodDark)
  for (const s of [-1, 1]) addBox(body, local(base, doorX + s * 0.105, floor + 0.17, fz + 0.016), 0.03, 0.36, 0.03, COL.frame)
  addBox(body, local(base, doorX, floor + 0.345, fz + 0.016), 0.24, 0.03, 0.03, COL.frame)
  addBox(body, local(base, doorX + 0.055, floor + 0.15, fz + 0.03), 0.02, 0.02, 0.02, C('#d8b25a'))
  addBox(body, local(base, doorX, floor - 0.01, fz + 0.07), 0.28, 0.05, 0.13, COL.stoneDark)
  addRoof(body, local(base, doorX, floor + 0.39, fz + 0.06), 0.3, 0.12, 0.07, 0.03, roof, accent)

  // Windows: frame, sill, cross mullions, shutters on the front, flower boxes on some.
  const rows = twoStorey ? [0.28, 0.73] : [0.55]
  const addWindow = (px: number, py: number, pz: number, ry: number, front: boolean) => {
    const m = local(base, px, py, pz, 0, ry, 0)
    addBox(body, m, 0.19, 0.19, 0.02, COL.frame)
    const pane = local(m, 0, 0, 0.012)
    addBox(glow, pane, 0.13, 0.13, 0.012, COL.frame, 0.12 + rand() * 0.85)
    addBox(body, local(m, 0, 0, 0.02), 0.012, 0.13, 0.008, COL.frame)
    addBox(body, local(m, 0, 0, 0.02), 0.13, 0.012, 0.008, COL.frame)
    addBox(body, local(m, 0, -0.105, 0.02), 0.23, 0.022, 0.05, COL.frame.clone().multiplyScalar(0.9))
    if (front) for (const s of [-1, 1]) addBox(body, local(m, s * 0.13, 0, 0.012, 0, s * 0.25, 0), 0.07, 0.2, 0.015, accent)
    if (front && rand() < 0.55) {
      addBox(body, local(m, 0, -0.135, 0.045), 0.2, 0.05, 0.06, COL.woodDark)
      for (let i = 0; i < 4; i++) {
        addBox(body, local(m, -0.07 + i * 0.047, -0.1, 0.045), 0.04, 0.035, 0.04, COL.leaf)
        addBox(body, local(m, -0.07 + i * 0.047, -0.08, 0.05), 0.025, 0.025, 0.025, FLOWERS[(h.seed + i) % FLOWERS.length])
      }
    }
  }
  for (const fy of rows) {
    const y = floor + h.wallH * fy
    for (const fx of [-0.3, 0.3]) {
      const x = fx * h.w
      if (Math.abs(x - doorX) < 0.22 && fy < 0.6) continue
      addWindow(x, y, fz + 0.012, 0, true)
    }
    addWindow(-h.w / 2 - 0.012, y, 0, -Math.PI / 2, false)
    addWindow(h.w / 2 + 0.012, y, 0, Math.PI / 2, false)
    addWindow(0, y, -h.d / 2 - 0.012, Math.PI, false)
  }
  // Small attic window in each gable.
  for (const s of [-1, 1]) {
    const m = local(base, s * (h.w / 2 + 0.01), floor + h.wallH + h.roofH * 0.4, 0, 0, s * Math.PI / 2, 0)
    addBox(body, m, 0.13, 0.13, 0.02, COL.frame)
    addBox(glow, local(m, 0, 0, 0.012), 0.08, 0.08, 0.012, COL.frame, 0.2 + rand() * 0.75)
  }

  if (h.chimney) {
    const ch = h.roofH + 0.28
    const cx = h.w * 0.28 * (rand() < 0.5 ? -1 : 1)
    const cz = -h.d * 0.2
    addBox(body, local(base, cx, floor + h.wallH + ch / 2 - 0.05, cz), 0.13, ch, 0.13, COL.chimney)
    addBox(body, local(base, cx, floor + h.wallH + ch * 0.55, cz), 0.145, 0.025, 0.145, COL.stoneDark)
    addBox(body, local(base, cx, floor + h.wallH + ch - 0.03, cz), 0.17, 0.05, 0.17, COL.stoneDark)
    out.chimneys.push(new Vector3(cx, floor + h.wallH + ch, cz).applyMatrix4(base))
  }

  // Woodpile against one side wall.
  if (rand() < 0.6) {
    const s = rand() < 0.5 ? -1 : 1
    const m = local(base, s * (h.w / 2 + 0.07), floor, -h.d * 0.15)
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 4 - row; i++) {
        const lz = (i - (3 - row) / 2) * 0.06
        const lm = local(m, 0, 0.03 + row * 0.052, lz, Math.PI / 2, 0, 0)
        addCyl(body, lm, 0.028, 0.028, 0.22, 6, COL.log)
        addCyl(body, local(lm, 0, 0.111, 0), 0.022, 0.022, 0.003, 6, COL.logEnd)
      }
  }
}

export interface VillageGeometry {
  body: BufferGeometry
  glow: BufferGeometry
  chimneys: Vector3[]
  lampLights: Vector3[]
  boat: BufferGeometry
  millTower: BufferGeometry
  /** Cap (roof, hood, tail pole): turns into the wind with the rotor; origin at the hub. */
  millCap: BufferGeometry
  millRotor: BufferGeometry
  millHub: Vector3
}

export function buildVillage(t: Terrain, layout: Layout): VillageGeometry {
  const rand = mulberry32(t.seed * 13 + 77)
  const out: Built = { body: new FlatMeshBuilder(), glow: new FlatMeshBuilder(), chimneys: [] }
  const { body, glow } = out
  const W = t.waterLevel
  const I = new Matrix4()

  for (const h of layout.houses) buildHouse(h, out)

  // Well on the plaza.
  {
    const { x, y, z } = layout.well
    const m = local(I, x, y, z)
    addCyl(body, local(m, 0, 0.1, 0), 0.2, 0.23, 0.3, 8, COL.stone)
    addCyl(body, local(m, 0, 0.255, 0), 0.15, 0.15, 0.01, 8, COL.waterDark)
    for (const s of [-1, 1]) addBox(body, local(m, s * 0.17, 0.42, 0), 0.04, 0.4, 0.04, COL.woodDark)
    addBox(body, local(m, 0, 0.55, 0, Math.PI / 2, 0, 0), 0.38, 0.03, 0.03, COL.woodDark)
    addRoof(body, local(m, 0, 0.6, 0), 0.4, 0.3, 0.16, 0.05, C('#a74c3c'), COL.woodDark)
  }

  // Dock: planks on posts.
  {
    const { x0, z0, x1, z1, dx, dz } = layout.dock
    const len = Math.hypot(x1 - x0, z1 - z0)
    const rot = Math.atan2(dx, dz)
    const y = W + 0.09
    const n = Math.round(len / 0.11)
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n
      const m = local(I, x0 + (x1 - x0) * f, y + (rand() - 0.5) * 0.012, z0 + (z1 - z0) * f, 0, rot + (rand() - 0.5) * 0.06, 0)
      addBox(body, m, 0.44, 0.03, 0.095, rand() < 0.5 ? COL.wood : COL.wood.clone().multiplyScalar(0.9))
    }
    for (let i = 0; i <= 3; i++) {
      const f = i / 3
      for (const s of [-1, 1]) {
        const px = x0 + (x1 - x0) * f + Math.cos(rot) * 0.21 * s
        const pz = z0 + (z1 - z0) * f - Math.sin(rot) * 0.21 * s
        addCyl(body, local(I, px, y - 0.2, pz), 0.025, 0.03, 0.5, 5, COL.woodDark)
      }
    }
  }

  // Street lamps: post + arm + glowing lantern.
  const lampLights: Vector3[] = []
  for (const l of layout.lamps) {
    const m = local(I, l.x, l.y, l.z)
    addCyl(body, local(m, 0, 0.3, 0), 0.018, 0.026, 0.6, 5, COL.post)
    addBox(body, local(m, 0, 0.64, 0), 0.1, 0.02, 0.1, COL.post)
    addBox(glow, local(m, 0, 0.58, 0), 0.07, 0.09, 0.07, COL.frame, -1)
    lampLights.push(new Vector3(l.x, l.y + 0.58, l.z))
  }

  // Boat (separate mesh so it can bob). Built around its own origin.
  const boatB = new FlatMeshBuilder()
  {
    const hull = new BoxGeometry(0.3, 0.12, 0.72, 1, 1, 6)
    boatB.addGeometry(hull, new Matrix4(), (a, b, c) => ((a.y + b.y + c.y) / 3 > 0.05 ? COL.wood.clone().multiplyScalar(1.15) : COL.woodDark), 0, (v) => {
      const k = Math.abs(v.z) / 0.36
      v.x *= 1 - 0.75 * k * k
      if (v.y < 0) v.x *= 0.65
      v.y += k * k * 0.04
    })
    hull.dispose()
    addBox(boatB, local(new Matrix4(), 0, 0.07, 0.05), 0.2, 0.02, 0.08, COL.wood)
  }

  // Windmill: static tower, a cap that turns into the wind, and the spinning rotor (axis +Z).
  const millB = new FlatMeshBuilder()
  const { x: mx, y: my, z: mz } = layout.windmill
  const millHub = new Vector3(mx, my - 0.05 + 1.48, mz)
  {
    const m = local(I, mx, my - 0.05, mz)
    // Stone plinth with a step, tapered whitewashed tower, wooden collar.
    addCyl(millB, local(m, 0, 0.06, 0), 0.46, 0.5, 0.16, 8, COL.stone)
    addCyl(millB, local(m, 0, 0.16, 0), 0.42, 0.44, 0.06, 8, COL.stoneDark)
    addCyl(millB, local(m, 0, 0.8, 0), 0.27, 0.4, 1.22, 8, COL.millWall)
    addCyl(millB, local(m, 0, 1.42, 0), 0.31, 0.29, 0.07, 8, COL.woodDark)
    // Stage (gallery) with railing around the middle.
    const gy = 0.62
    addCyl(millB, local(m, 0, gy, 0), 0.56, 0.56, 0.035, 12, COL.wood)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const px = Math.sin(a) * 0.53
      const pz = Math.cos(a) * 0.53
      addBox(millB, local(m, px, gy + 0.09, pz), 0.02, 0.16, 0.02, COL.rail)
      // Rail segment to the next post.
      const a2 = ((i + 0.5) / 12) * Math.PI * 2
      addBox(millB, local(m, Math.sin(a2) * 0.525, gy + 0.17, Math.cos(a2) * 0.525, 0, a2 + Math.PI / 2, 0), 0.28, 0.018, 0.018, COL.rail)
    }
    // Struts under the stage.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      addBox(millB, local(m, Math.sin(a) * 0.44, gy - 0.1, Math.cos(a) * 0.44, 0, a, 0.6), 0.025, 0.24, 0.025, COL.rail)
    }
    // Door with frame and step, a few windows climbing the tower.
    addBox(millB, local(m, 0, 0.32, 0.385, -0.12, 0, 0), 0.17, 0.3, 0.03, COL.door)
    addBox(millB, local(m, 0, 0.485, 0.37, -0.12, 0, 0), 0.22, 0.03, 0.035, COL.frame)
    addBox(millB, local(m, 0, 0.18, 0.47), 0.26, 0.04, 0.12, COL.stoneDark)
    const wins: [number, number, number][] = [
      [0.4, 0.95, 0.34],
      [-1.2, 1.15, 0.31],
      [2.4, 0.42, 0.37],
    ]
    for (const [a, y, r] of wins) {
      const wm = local(m, Math.sin(a) * r, y, Math.cos(a) * r, -0.1, a, 0)
      addBox(millB, wm, 0.12, 0.14, 0.025, COL.frame)
      addBox(glow, local(wm, 0, 0, 0.014), 0.08, 0.1, 0.012, COL.frame, 0.3 + rand() * 0.6)
    }
  }

  // Cap: built around the hub so it can yaw with the rotor.
  const capB = new FlatMeshBuilder()
  {
    const m = new Matrix4()
    const cone = new ConeGeometry(0.36, 0.45, 8)
    capB.addGeometry(cone, local(m, 0, 0.19, 0), COL.millRoof)
    cone.dispose()
    addCyl(capB, local(m, 0, -0.02, 0), 0.33, 0.33, 0.05, 8, COL.millRoof.clone().multiplyScalar(0.75))
    addCyl(capB, local(m, 0, 0.43, 0), 0.025, 0.04, 0.06, 6, COL.woodDark)
    // Hood over the wind shaft.
    addBox(capB, local(m, 0, 0.02, 0.2), 0.2, 0.17, 0.2, COL.millRoof)
    addRoof(capB, local(m, 0, 0.105, 0.2, 0, Math.PI / 2, 0), 0.2, 0.2, 0.08, 0.02, COL.millRoof, COL.millRoof)
    // Tail pole down to the ground (used to turn the cap), with its cart wheel.
    const tail = new Vector3(0, -1.32, -1.0)
    const from = new Vector3(0, -0.02, -0.25)
    const mid = from.clone().add(tail).multiplyScalar(0.5)
    const len = from.distanceTo(tail)
    addBox(capB, local(m, mid.x, mid.y, mid.z, Math.atan2(-(tail.z - from.z), -(tail.y - from.y)), 0, 0), 0.04, len, 0.04, COL.woodDark)
    for (const s of [-1, 1])
      addBox(capB, local(m, s * 0.1, -0.35, -0.42, Math.atan2(-0.6, 0.9), 0, s * 0.25), 0.025, 0.7, 0.025, COL.woodDark)
    addCyl(capB, local(m, 0, tail.y + 0.06, tail.z, 0, 0, Math.PI / 2), 0.07, 0.07, 0.03, 8, COL.wood)
  }

  // Rotor: shaft, four stocks with lattice sail frames and cloth.
  const rotorB = new FlatMeshBuilder()
  {
    const m = new Matrix4()
    addCyl(rotorB, local(m, 0, 0, 0.12, Math.PI / 2, 0, 0), 0.06, 0.07, 0.24, 6, COL.woodDark)
    addCyl(rotorB, local(m, 0, 0, 0.27, Math.PI / 2, 0, 0), 0.075, 0.06, 0.07, 6, COL.wood)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const arm = local(m, 0, 0, 0.25, 0, 0, a)
      addBox(rotorB, local(arm, 0, 0.44, 0), 0.04, 0.84, 0.032, COL.woodDark)
      // Lattice: outer rail + crossbars.
      const x0 = 0.02
      const x1 = 0.2
      addBox(rotorB, local(arm, x1, 0.53, 0.004), 0.018, 0.6, 0.018, COL.woodDark)
      for (let k = 0; k <= 7; k++) addBox(rotorB, local(arm, (x0 + x1) / 2, 0.23 + k * 0.086, 0.004), x1 - x0, 0.014, 0.014, COL.woodDark)
      // Cloth slightly behind the frame, a touch narrower so the lattice shows.
      addBox(rotorB, local(arm, 0.11, 0.53, -0.012), 0.16, 0.58, 0.008, COL.sail)
    }
  }

  const glowGeo = out.glow.build('aRand')
  return {
    body: out.body.build(),
    glow: glowGeo,
    chimneys: out.chimneys,
    lampLights,
    boat: boatB.build(),
    millTower: millB.build(),
    millCap: capB.build(),
    millRotor: rotorB.build(),
    millHub,
  }
}
