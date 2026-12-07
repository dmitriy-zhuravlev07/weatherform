import {
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  Vector3,
  Euler,
} from 'three'
import { FlatMeshBuilder } from '../../geo/FlatMeshBuilder'
import { mulberry32 } from '../../utils/math'

/**
 * Procedural low-poly plant models. Every geometry carries an `aFoliage` attribute
 * (1 = leaves/needles, 0 = wood) so the season system can recolor foliage only.
 */

const C = (hex: string) => new Color(hex)
const TRUNK = C('#7a5a3e')
const TRUNK_DARK = C('#5e4632')
const BIRCH = C('#ece6da')

const _m = new Matrix4()
const _q = new Quaternion()
const _e = new Euler()
const _s = new Vector3()
const _p = new Vector3()

function mat(px: number, py: number, pz: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz)
  _q.setFromEuler(_e)
  return _m.compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz))
}

function jitterer(rand: () => number, amount: number) {
  return (v: Vector3) => {
    v.x += (rand() - 0.5) * amount
    v.y += (rand() - 0.5) * amount
    v.z += (rand() - 0.5) * amount
  }
}

function tint(base: Color, rand: () => number, amount = 0.12) {
  const hsl = { h: 0, s: 0, l: 0 }
  base.getHSL(hsl)
  return new Color().setHSL(hsl.h + (rand() - 0.5) * 0.03, hsl.s, hsl.l * (1 - amount / 2 + rand() * amount))
}

export function conifer(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#3f7f52'), rand)
  const trunkH = 0.28 + rand() * 0.1
  mb.addGeometry(new CylinderGeometry(0.045, 0.07, trunkH, 5), mat(0, trunkH / 2, 0), TRUNK, 0)
  const tiers = 3 + Math.floor(rand() * 2)
  let y = trunkH * 0.6
  let r = 0.42 + rand() * 0.12
  for (let i = 0; i < tiers; i++) {
    const h = r * (1.35 + rand() * 0.2)
    const shade = green.clone().multiplyScalar(1 + i * 0.07)
    mb.addGeometry(
      new ConeGeometry(r, h, 7, 1),
      mat(0, y + h / 2, 0, 1, 1, 1, 0, rand() * 6.28, 0),
      shade,
      1,
      jitterer(rand, 0.06),
    )
    y += h * 0.48
    r *= 0.74
  }
  return mb.build('aFoliage')
}

export function roundTree(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#6cb257'), rand)
  const trunkH = 0.45 + rand() * 0.15
  mb.addGeometry(new CylinderGeometry(0.05, 0.08, trunkH, 5), mat(0, trunkH / 2, 0), TRUNK, 0)
  // Branches: give the crown a skeleton, visible once the leaves fall.
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * 6.28 + rand() * 0.8
    const tilt = 0.55 + rand() * 0.3
    const len = 0.22 + rand() * 0.12
    const y = trunkH * (0.75 + rand() * 0.25)
    mb.addGeometry(
      new CylinderGeometry(0.014, 0.03, len, 4),
      mat(Math.cos(a) * Math.sin(tilt) * len * 0.5, y + Math.cos(tilt) * len * 0.5, Math.sin(a) * Math.sin(tilt) * len * 0.5, 1, 1, 1, Math.sin(a) * tilt, 0, -Math.cos(a) * tilt),
      TRUNK,
      0,
    )
  }
  const blobs = 2 + Math.floor(rand() * 2)
  for (let i = 0; i < blobs; i++) {
    const r = (i === 0 ? 0.42 : 0.3) + rand() * 0.1
    const a = rand() * 6.28
    const off = i === 0 ? 0 : 0.22
    mb.addGeometry(
      new IcosahedronGeometry(r, 1),
      mat(Math.cos(a) * off, trunkH + r * 0.7 + (i === 0 ? 0 : 0.12 + rand() * 0.15), Math.sin(a) * off, 1, 0.85, 1),
      green.clone().multiplyScalar(i === 0 ? 1 : 1.08),
      1,
      jitterer(rand, 0.09),
    )
  }
  return mb.build('aFoliage')
}

export function birch(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#93c968'), rand)
  const trunkH = 0.75 + rand() * 0.2
  mb.addGeometry(new CylinderGeometry(0.035, 0.055, trunkH, 5), mat(0, trunkH / 2, 0), (a, b, c) =>
    (a.y + b.y + c.y) / 3 < 0.1 ? TRUNK_DARK : BIRCH,
  0)
  mb.addGeometry(
    new IcosahedronGeometry(0.3, 1),
    mat(0, trunkH + 0.1, 0, 0.85, 1.75, 0.85),
    green,
    1,
    jitterer(rand, 0.07),
  )
  return mb.build('aFoliage')
}

export function bush(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#5c9c4c'), rand)
  const n = 2 + Math.floor(rand() * 2)
  for (let i = 0; i < n; i++) {
    const r = 0.16 + rand() * 0.1
    const a = rand() * 6.28
    mb.addGeometry(
      new IcosahedronGeometry(r, 0),
      mat(Math.cos(a) * 0.14 * i, r * 0.7, Math.sin(a) * 0.14 * i, 1, 0.8, 1),
      green.clone().multiplyScalar(1 + i * 0.06),
      1,
      jitterer(rand, 0.05),
    )
  }
  return mb.build('aFoliage')
}

export function rock(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const base = tint(C('#a39d94'), rand, 0.15)
  mb.addGeometry(
    new IcosahedronGeometry(0.22, 0),
    mat(0, 0.06, 0, 1.2, 0.7, 1),
    (a, b, c) => (FlatMeshBuilder.normal(a, b, c).y > 0.7 ? base.clone().multiplyScalar(1.1) : base),
    0,
    jitterer(rand, 0.12),
  )
  return mb.build('aFoliage')
}

/**
 * A tuft of blades with a dark-root → light-tip gradient and up-facing normals,
 * so it lights like the ground it grows from. Colors are multipliers on the
 * per-instance ground color. Variants: 0–1 short meadow, 2 tall wispy, 3 seed heads.
 */
export function grassTuft(seed: number, variant = 0): BufferGeometry {
  const rand = mulberry32(seed)
  const pos: number[] = []
  const col: number[] = []
  const tall = variant === 2
  const seedy = variant === 3
  const blades = tall ? 7 : 6 + Math.floor(rand() * 3)
  const pushV = (x: number, y: number, z: number, shade: number, warm = 0) => {
    pos.push(x, y, z)
    col.push(shade + warm * 0.15, shade + warm * 0.08, shade * (1 - warm * 0.4))
  }
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * 6.28 + rand() * 0.9
    const r = 0.02 + rand() * 0.06
    const bx = Math.cos(a) * r
    const bz = Math.sin(a) * r
    const h = (tall ? 0.3 : 0.15) + rand() * (tall ? 0.18 : 0.13)
    const lean = 0.04 + rand() * (tall ? 0.12 : 0.07)
    const w = 0.016 + rand() * 0.01
    const px = -Math.sin(a) * w
    const pz = Math.cos(a) * w
    const tipShade = 1.1 + rand() * 0.25
    const dry = seedy ? 0.6 : rand() * 0.2
    // Two-segment blade: root quad → mid → tip, gently curving outward.
    const mx = bx + Math.cos(a) * lean * 0.35
    const mz = bz + Math.sin(a) * lean * 0.35
    const tx = bx + Math.cos(a) * lean
    const tz = bz + Math.sin(a) * lean
    pushV(bx - px, 0, bz - pz, 0.62)
    pushV(bx + px, 0, bz + pz, 0.62)
    pushV(mx + px * 0.6, h * 0.55, mz + pz * 0.6, 0.9, dry * 0.5)
    pushV(bx - px, 0, bz - pz, 0.62)
    pushV(mx + px * 0.6, h * 0.55, mz + pz * 0.6, 0.9, dry * 0.5)
    pushV(mx - px * 0.6, h * 0.55, mz - pz * 0.6, 0.9, dry * 0.5)
    pushV(mx - px * 0.6, h * 0.55, mz - pz * 0.6, 0.9, dry * 0.5)
    pushV(mx + px * 0.6, h * 0.55, mz + pz * 0.6, 0.9, dry * 0.5)
    pushV(tx, h, tz, tipShade, dry)
    if (seedy && i % 2 === 0) {
      // Small oat-like seed head.
      const s = 0.018
      pushV(tx - px, h - 0.02, tz - pz, 1.3, 1)
      pushV(tx + px, h - 0.02, tz + pz, 1.3, 1)
      pushV(tx + Math.cos(a) * s, h + 0.05, tz + Math.sin(a) * s, 1.45, 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setAttribute('normal', new Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('aFoliage', new Float32BufferAttribute(new Array(pos.length / 3).fill(1), 1))
  g.computeBoundingSphere()
  return g
}

/** Fern: arching fronds fanned around the center. */
export function fern(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const base = tint(C('#4f8f45'), rand)
  const fronds = 6 + Math.floor(rand() * 3)
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * 6.28 + rand() * 0.5
    const len = 0.22 + rand() * 0.12
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const w = 0.05
    const p0 = { x: 0, y: 0.02, z: 0 }
    const p1 = { x: ca * len * 0.5 - sa * w, y: 0.13, z: sa * len * 0.5 + ca * w }
    const p2 = { x: ca * len * 0.5 + sa * w, y: 0.13, z: sa * len * 0.5 - ca * w }
    const p3 = { x: ca * len, y: 0.06, z: sa * len }
    const c = base.clone().multiplyScalar(0.9 + rand() * 0.25)
    mb.tri(p0, p1, p2, c, 1)
    mb.tri(p1, p3, p2, c.clone().multiplyScalar(1.1), 1)
  }
  return mb.build('aFoliage')
}

/** Clump of reeds with a couple of cattail heads. */
export function reeds(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#86b45a'), rand)
  const n = 6 + Math.floor(rand() * 3)
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.28
    const r = rand() * 0.07
    const bx = Math.cos(a) * r
    const bz = Math.sin(a) * r
    const h = 0.28 + rand() * 0.2
    const lean = (rand() - 0.5) * 0.12
    const w = 0.024
    mb.tri({ x: bx - w, y: -0.05, z: bz }, { x: bx + w, y: -0.05, z: bz }, { x: bx + lean, y: h, z: bz + lean * 0.5 }, green, 1)
    mb.tri({ x: bx, y: -0.05, z: bz - w }, { x: bx, y: -0.05, z: bz + w }, { x: bx + lean, y: h, z: bz + lean * 0.5 }, green.clone().multiplyScalar(0.85), 1)
    if (i === 0) {
      const head = new CylinderGeometry(0.018, 0.018, 0.08, 5)
      mb.addGeometry(head, mat(bx + lean * 0.8, h * 0.82, bz + lean * 0.4), C('#7a5232'), 0)
      head.dispose()
    }
  }
  return mb.build('aFoliage')
}

/** Lily pad (notched disc), optionally with a small flower. */
export function lilyPad(seed: number, flower: boolean): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const green = tint(C('#4f9a4a'), rand)
  const seg = 9
  const r = 0.11 + rand() * 0.04
  for (let i = 0; i < seg - 1; i++) {
    const a0 = 0.35 + (i / seg) * 6.28
    const a1 = 0.35 + ((i + 1) / seg) * 6.28
    mb.tri({ x: 0, y: 0, z: 0 }, { x: Math.cos(a1) * r, y: 0, z: Math.sin(a1) * r }, { x: Math.cos(a0) * r, y: 0, z: Math.sin(a0) * r }, green.clone().multiplyScalar(0.92 + rand() * 0.16), 1)
  }
  if (flower) {
    const g = new ConeGeometry(0.035, 0.05, 6)
    mb.addGeometry(g, mat(0.02, 0.02, 0.01), C('#ffd6e6'), 0)
    g.dispose()
  }
  return mb.build('aFoliage')
}

export function log(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const len = 0.6 + rand() * 0.3
  const g = new CylinderGeometry(0.07, 0.08, len, 6)
  mb.addGeometry(g, mat(0, 0.06, 0, 1, 1, 1, 0, 0, Math.PI / 2), (a, b, c) =>
    Math.abs(FlatMeshBuilder.normal(a, b, c).x) > 0.9 ? C('#c9a274') : TRUNK, 0, jitterer(rand, 0.02))
  g.dispose()
  const moss = new IcosahedronGeometry(0.06, 0)
  mb.addGeometry(moss, mat(len * 0.15, 0.12, 0.02, 1.4, 0.5, 1), C('#6f9a4e'), 1)
  moss.dispose()
  return mb.build('aFoliage')
}

export function stump(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const h = 0.1 + rand() * 0.08
  const g = new CylinderGeometry(0.08, 0.11, h, 6)
  mb.addGeometry(g, mat(0, h / 2, 0), (a, b, c) => (FlatMeshBuilder.normal(a, b, c).y > 0.9 ? C('#d1ad7d') : TRUNK), 0, jitterer(rand, 0.02))
  g.dispose()
  return mb.build('aFoliage')
}

export function mushroom(seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const mb = new FlatMeshBuilder()
  const cap = seed % 2 ? C('#d9473a') : C('#c99a63')
  for (let i = 0; i < 2 + Math.floor(rand() * 2); i++) {
    const ox = (rand() - 0.5) * 0.08
    const oz = (rand() - 0.5) * 0.08
    const s = 0.7 + rand() * 0.5
    const stem = new CylinderGeometry(0.008, 0.01, 0.05, 4)
    mb.addGeometry(stem, mat(ox, 0.025 * s, oz, s, s, s), C('#f1e8d6'), 0)
    stem.dispose()
    const top = new ConeGeometry(0.03, 0.025, 6)
    mb.addGeometry(top, mat(ox, 0.055 * s, oz, s, s, s), cap, 0)
    top.dispose()
  }
  return mb.build('aFoliage')
}

export function flowerStem(): BufferGeometry {
  const mb = new FlatMeshBuilder()
  mb.addGeometry(new CylinderGeometry(0.008, 0.01, 0.16, 3), mat(0, 0.08, 0), C('#5e9e48'), 1)
  return mb.build('aFoliage')
}

export function flowerHead(): BufferGeometry {
  const mb = new FlatMeshBuilder()
  mb.addGeometry(new IcosahedronGeometry(0.038, 0), mat(0, 0.17, 0, 1, 0.7, 1), C('#ffffff'), 1)
  return mb.build('aFoliage')
}
