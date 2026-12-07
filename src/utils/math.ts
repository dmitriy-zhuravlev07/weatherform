export const TAU = Math.PI * 2

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Deterministic PRNG in [0, 1). */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance from point to segment AB plus the projection parameter t in [0, 1]. */
export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  const t = len2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1) : 0
  const cx = ax + dx * t
  const cz = az + dz * t
  return { d: Math.hypot(px - cx, pz - cz), t }
}

/** Distance from point to polyline plus normalized arc position (0 at start, 1 at end). */
export function distToPolyline(px: number, pz: number, pts: ReadonlyArray<readonly [number, number]>) {
  let best = Infinity
  let bestS = 0
  let acc = 0
  const lens: number[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    lens.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
  }
  const total = lens.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pts.length - 1; i++) {
    const r = distToSegment(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
    if (r.d < best) {
      best = r.d
      bestS = (acc + r.t * lens[i]) / total
    }
    acc += lens[i]
  }
  return { d: best, s: bestS }
}
