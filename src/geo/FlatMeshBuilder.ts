import { BufferAttribute, BufferGeometry, Color, type Matrix4, Vector3 } from 'three'

const _v = new Vector3()
const _ab = new Vector3()
const _ac = new Vector3()
const _n = new Vector3()

export type V3 = { x: number; y: number; z: number }

/**
 * Accumulates non-indexed triangles with one color per face → crisp flat-shaded low-poly.
 */
export class FlatMeshBuilder {
  private pos: number[] = []
  private col: number[] = []
  private extra: number[] = []

  /** Face normal of a triangle (normalized). */
  static normal(a: V3, b: V3, c: V3, out = _n) {
    _ab.set(b.x - a.x, b.y - a.y, b.z - a.z)
    _ac.set(c.x - a.x, c.y - a.y, c.z - a.z)
    return out.crossVectors(_ab, _ac).normalize()
  }

  /**
   * Adds a triangle. If `outwardFrom` is given, winding is flipped so the face normal
   * points away from that point.
   */
  tri(a: V3, b: V3, c: V3, color: Color, extra = 0, outwardFrom?: V3) {
    if (outwardFrom) {
      const n = FlatMeshBuilder.normal(a, b, c)
      const cx = (a.x + b.x + c.x) / 3 - outwardFrom.x
      const cy = (a.y + b.y + c.y) / 3 - outwardFrom.y
      const cz = (a.z + b.z + c.z) / 3 - outwardFrom.z
      if (n.x * cx + n.y * cy + n.z * cz < 0) {
        const t = b
        b = c
        c = t
      }
    }
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    for (let i = 0; i < 3; i++) {
      this.col.push(color.r, color.g, color.b)
      this.extra.push(extra)
    }
  }

  /**
   * Appends every triangle of a three.js geometry, transformed by `matrix`.
   * `jitter` displaces shared corners consistently (keyed by original position) for an organic look.
   */
  addGeometry(
    geom: BufferGeometry,
    matrix: Matrix4,
    color: Color | ((a: V3, b: V3, c: V3) => Color),
    extra = 0,
    jitter?: (v: Vector3) => void,
  ) {
    const pos = geom.attributes.position
    const index = geom.index
    const count = index ? index.count : pos.count
    const cache = new Map<string, V3>()
    const get = (i: number): V3 => {
      _v.fromBufferAttribute(pos, i)
      const key = `${_v.x.toFixed(4)},${_v.y.toFixed(4)},${_v.z.toFixed(4)}`
      let out = cache.get(key)
      if (!out) {
        if (jitter) jitter(_v)
        _v.applyMatrix4(matrix)
        out = { x: _v.x, y: _v.y, z: _v.z }
        cache.set(key, out)
      }
      return out
    }
    for (let i = 0; i < count; i += 3) {
      const a = get(index ? index.getX(i) : i)
      const b = get(index ? index.getX(i + 1) : i + 1)
      const c = get(index ? index.getX(i + 2) : i + 2)
      this.tri(a, b, c, typeof color === 'function' ? color(a, b, c) : color, extra)
    }
  }

  /** Quad a-b-c-d (counter-clockwise when viewed from the front). */
  quad(a: V3, b: V3, c: V3, d: V3, color: Color, extra = 0) {
    this.tri(a, b, c, color, extra)
    this.tri(a, c, d, color, extra)
  }

  get triangleCount() {
    return this.pos.length / 9
  }

  build(extraName?: string) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    if (extraName) g.setAttribute(extraName, new BufferAttribute(new Float32Array(this.extra), 1))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}
