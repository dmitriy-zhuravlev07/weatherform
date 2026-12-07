import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DataTexture,
  FloatType,
  type InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  RGBAFormat,
  Vector3,
} from 'three'
import { env } from '../../sim/env'
import { weather, type WindTrail } from '../../sim/weather'
import { mulberry32 } from '../../utils/math'
import type { Terrain } from '../terrain/terrain'

const FIELD = 48
const MAX_STREAKS = 160

interface Streak {
  trail: WindTrail
  s: number
  lateral: number
  height: number
  speed: number
}

function pointAt(t: WindTrail, s: number, out: { x: number; z: number; tx: number; tz: number }) {
  let acc = 0
  for (let i = 0; i < t.pts.length - 1; i++) {
    const p = t.pts[i]
    const q = t.pts[i + 1]
    const l = Math.hypot(q.x - p.x, q.z - p.z)
    if (acc + l >= s || i === t.pts.length - 2) {
      const u = l > 0 ? Math.min(1, (s - acc) / l) : 0
      out.x = p.x + (q.x - p.x) * u
      out.z = p.z + (q.z - p.z) * u
      out.tx = l > 0 ? (q.x - p.x) / l : 1
      out.tz = l > 0 ? (q.z - p.z) / l : 0
      return acc + l
    }
    acc += l
  }
  return acc
}

function trailLength(t: WindTrail) {
  let L = 0
  for (let i = 0; i < t.pts.length - 1; i++) L += Math.hypot(t.pts[i + 1].x - t.pts[i].x, t.pts[i + 1].z - t.pts[i].z)
  return L
}

/**
 * Wind brush: bakes trails into a small flow-field texture (read by the vegetation wind shader)
 * and draws airy streaks racing along each stroke.
 */
export function WindTrails({ terrain }: { terrain: Terrain }) {
  const field = useMemo(() => {
    const data = new Float32Array(FIELD * FIELD * 4)
    const tex = new DataTexture(data, FIELD, FIELD, RGBAFormat, FloatType)
    tex.minFilter = LinearFilter
    tex.magFilter = LinearFilter
    tex.needsUpdate = true
    env.uFlowField.value = tex
    return { data, tex, wasActive: false }
  }, [])

  const mesh = useRef<InstancedMesh>(null)
  const geo = useMemo(() => new BoxGeometry(0.9, 0.018, 0.018), [])
  const mat = useMemo(
    () => new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending, toneMapped: false }),
    [],
  )
  useEffect(
    () => () => {
      field.tex.dispose()
      geo.dispose()
      mat.dispose()
    },
    [field, geo, mat],
  )

  const streaks = useRef<Streak[]>([])
  const seen = useRef(new WeakSet<WindTrail>())
  const spawnAcc = useMemo(() => new WeakMap<WindTrail, number>(), [])
  const rand = useMemo(() => mulberry32(808), [])
  const tmp = useMemo(
    () => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(1, 1, 1), x: new Vector3(1, 0, 0), d: new Vector3(), c: new Color(), pt: { x: 0, z: 0, tx: 1, tz: 0 } }),
    [],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)

    // 1. Flow field.
    const active = weather.trails.length > 0
    if (active || field.wasActive) {
      const b = env.uAccumBounds.value
      const f: [number, number] = [0, 0]
      for (let j = 0; j < FIELD; j++) {
        for (let i = 0; i < FIELD; i++) {
          weather.flowAt(b.x + ((i + 0.5) / FIELD) * b.z, b.y + ((j + 0.5) / FIELD) * b.w, f)
          const k = (j * FIELD + i) * 4
          field.data[k] = f[0]
          field.data[k + 1] = f[1]
        }
      }
      field.tex.needsUpdate = true
      field.wasActive = active
    }

    // 2. Spawn streaks: a burst for finished strokes, a steady stream along live (being-drawn) ones.
    const spawn = (t: WindTrail, s: number) => {
      if (streaks.current.length >= MAX_STREAKS) streaks.current.shift()
      streaks.current.push({ trail: t, s, lateral: (rand() - 0.5) * 1.1, height: 0.25 + rand() * 1.1, speed: 4 + rand() * 4 })
    }
    for (const t of weather.trails) {
      const L = trailLength(t)
      if (t.live) {
        seen.current.add(t)
        let acc = (spawnAcc.get(t) ?? 0) + dt * Math.min(40, 8 + L * 4)
        while (acc >= 1) {
          acc -= 1
          spawn(t, t.offset + rand() * L * 0.75)
        }
        spawnAcc.set(t, acc)
        continue
      }
      if (seen.current.has(t)) continue
      seen.current.add(t)
      const n = Math.min(60, Math.round(L * 5))
      for (let i = 0; i < n; i++) spawn(t, t.offset - rand() * L * 0.8)
    }

    // 3. Move & draw streaks.
    const im = mesh.current
    if (!im) return
    let n = 0
    for (let i = streaks.current.length - 1; i >= 0; i--) {
      const st = streaks.current[i]
      const L = trailLength(st.trail)
      const o = st.trail.offset
      st.s += st.speed * dt
      // Live strokes keep growing: streaks that reach the pointer just fade out.
      const past = st.trail.live ? st.s - o > L + 0.3 : st.s - o > L + 1
      if (st.trail.strength <= 0 || past || (st.trail.live && st.s < o - 0.5)) {
        if (st.trail.strength > 0.2 && !st.trail.live) st.s = o - rand() * 2
        else {
          streaks.current.splice(i, 1)
          continue
        }
      }
      const ls = st.s - o
      if (ls < 0) continue
      const { pt } = tmp
      pointAt(st.trail, ls, pt)
      const x = pt.x - pt.tz * st.lateral
      const z = pt.z + pt.tx * st.lateral
      const g = Math.max(terrain.height(x, z), terrain.waterLevel)
      tmp.p.set(x, g + st.height + Math.sin(st.s * 2 + st.lateral * 5) * 0.08, z)
      tmp.d.set(pt.tx, 0, pt.tz)
      tmp.q.setFromUnitVectors(tmp.x, tmp.d)
      const fade = Math.min(1, ls * 2, Math.max(0, (st.trail.live ? L + 0.3 : L + 1) - ls)) * st.trail.strength
      tmp.s.set(0.6 + st.speed * 0.08, 1, 1)
      tmp.m.compose(tmp.p, tmp.q, tmp.s)
      im.setMatrixAt(n, tmp.m)
      im.setColorAt(n, tmp.c.setScalar(fade * 0.9))
      n++
    }
    im.count = n
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[geo, mat, MAX_STREAKS]} frustumCulled={false} renderOrder={4}>
      <instancedBufferAttribute attach="instanceColor" args={[new Float32Array(MAX_STREAKS * 3), 3]} />
    </instancedMesh>
  )
}
