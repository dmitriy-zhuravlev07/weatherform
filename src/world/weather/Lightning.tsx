import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BoxGeometry,
  type InstancedMesh,
  Matrix4,
  Quaternion,
  type BufferGeometry,
  Color,
  CurvePath,
  Group,
  LineCurve3,
  Mesh,
  MeshBasicMaterial,
  type PointLight,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { weather, type Strike } from '../../sim/weather'
import { mulberry32 } from '../../utils/math'
import { shake } from '../fx/shake'
import type { Terrain } from '../terrain/terrain'

const UP = new Vector3(0, 0, 1)

const LIFE = 0.5

/** Jagged path by recursive midpoint displacement. */
function jag(a: Vector3, b: Vector3, depth: number, rand: () => number, out: Vector3[]) {
  if (depth === 0) {
    out.push(b.clone())
    return
  }
  const len = a.distanceTo(b)
  const mid = a.clone().lerp(b, 0.4 + rand() * 0.2)
  mid.x += (rand() - 0.5) * len * 0.32
  mid.z += (rand() - 0.5) * len * 0.32
  mid.y += (rand() - 0.5) * len * 0.08
  jag(a, mid, depth - 1, rand, out)
  jag(mid, b, depth - 1, rand, out)
}

function tube(points: Vector3[], radius: number) {
  const path = new CurvePath<Vector3>()
  for (let i = 0; i < points.length - 1; i++) path.add(new LineCurve3(points[i], points[i + 1]))
  return new TubeGeometry(path, points.length * 2, radius, 3, false)
}

function buildBolt(s: Strike, seed: number): BufferGeometry {
  const rand = mulberry32(seed)
  const main: Vector3[] = [s.from.clone()]
  jag(s.from, s.to, 6, rand, main)
  const parts = [tube(main, 0.035)]
  // Side branches that fizzle out.
  const branches = 2 + Math.floor(rand() * 3)
  for (let i = 0; i < branches; i++) {
    const start = main[Math.floor(main.length * (0.15 + rand() * 0.5))]
    const end = start.clone().add(new Vector3((rand() - 0.5) * 2.5, -(1 + rand() * 2), (rand() - 0.5) * 2.5))
    const pts: Vector3[] = [start.clone()]
    jag(start, end, 4, rand, pts)
    parts.push(tube(pts, 0.016))
  }
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

interface Active {
  mesh: Mesh
  light: number
  age: number
}

interface Spark {
  p: Vector3
  v: Vector3
  life: number
}

const MAX_SPARKS = 90
const _m = new Matrix4()
const _s = new Vector3()
const _q = new Quaternion()

/** Renders lightning bolts from weather.strikes plus a brief point-light flash at the impact. */
export interface StrikeTarget {
  x: number
  y: number
  z: number
  kind: 'tree' | 'house' | 'mill'
}

export function Lightning({ terrain, targets }: { terrain: Terrain; targets: StrikeTarget[] }) {
  const group = useRef<Group>(null)
  const light = useRef<PointLight>(null)
  const material = useMemo(
    () => new MeshBasicMaterial({ color: new Color(3.2, 3.4, 4.2), toneMapped: false, transparent: true, depthWrite: false }),
    [],
  )
  const active = useRef<Active[]>([])
  const seed = useRef(1)
  const sparks = useRef<Spark[]>([])
  const sparkMesh = useRef<InstancedMesh>(null)
  const glow = useRef<Mesh>(null)
  const glowAge = useRef(10)
  const rand = useMemo(() => mulberry32(4711), [])
  const sparkGeo = useMemo(() => new BoxGeometry(0.03, 0.03, 0.09), [])
  const sparkMat = useMemo(() => new MeshBasicMaterial({ color: new Color(4, 3, 1.6), toneMapped: false }), [])
  const glowMat = useMemo(
    () => new MeshBasicMaterial({ color: new Color(3, 3.2, 4), toneMapped: false, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    [],
  )

  useEffect(
    () => () => {
      material.dispose()
      sparkGeo.dispose()
      sparkMat.dispose()
      glowMat.dispose()
    },
    [material, sparkGeo, sparkMat, glowMat],
  )
  const camera = useThree((st) => st.camera)

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const g = group.current
    if (!g) return

    // Consume new strikes.
    while (weather.strikes.length) {
      const s = weather.strikes.shift()!
      // Tall things attract lightning: snap to the nearest roof, mill or treetop in reach.
      const auto = Number.isNaN(s.to.y)
      const reach = auto ? 1.3 : 0.7
      let hitTarget: StrikeTarget | null = null
      let best = Infinity
      for (const t of targets) {
        const d = Math.hypot(t.x - s.to.x, t.z - s.to.z) - t.y * 0.15
        if (d < reach && d < best) {
          best = d
          hitTarget = t
        }
      }
      if (hitTarget) s.to.set(hitTarget.x, hitTarget.y, hitTarget.z)
      else if (auto) s.to.y = Math.max(terrain.height(s.to.x, s.to.z), terrain.waterLevel)
      const mesh = new Mesh(buildBolt(s, seed.current++), material.clone())
      g.add(mesh)
      active.current.push({ mesh, light: 1, age: 0 })
      if (light.current) light.current.position.copy(s.to).add(new Vector3(0, 0.6, 0))

      // Impact: glow burst, sparks, scorch, maybe fire, camera shake by proximity.
      if (s.to.y > -5) {
        glowAge.current = 0
        glow.current?.position.copy(s.to)
        for (let k = 0; k < 28; k++) {
          if (sparks.current.length >= MAX_SPARKS) sparks.current.shift()
          const a = rand() * Math.PI * 2
          const sp = 1.2 + rand() * 2.5
          sparks.current.push({
            p: s.to.clone().add(new Vector3(0, 0.05, 0)),
            v: new Vector3(Math.cos(a) * sp, 1.5 + rand() * 3, Math.sin(a) * sp),
            life: 0.5 + rand() * 0.6,
          })
        }
        weather.scorches.push({ x: s.to.x, z: s.to.z })
        const wet = weather.precipAt(s.to.x, s.to.z)
        if (hitTarget && wet < 0.75 && rand() < (hitTarget.kind === 'tree' ? 0.7 : 0.9)) {
          const size = hitTarget.kind === 'tree' ? 1 : 1.6
          weather.ignite(hitTarget.x, hitTarget.y - (hitTarget.kind === 'tree' ? 0.5 : 0.25), hitTarget.z, size)
        }
      }
      const camDist = camera.position.distanceTo(s.to)
      shake.add(Math.max(0.25, 1 - camDist / 40) * 0.8)
    }

    // Sparks with gravity.
    const sm = sparkMesh.current
    if (sm) {
      let n = 0
      for (let i = sparks.current.length - 1; i >= 0; i--) {
        const sp = sparks.current[i]
        sp.life -= dt
        if (sp.life <= 0) {
          sparks.current.splice(i, 1)
          continue
        }
        sp.v.y -= 9 * dt
        sp.p.addScaledVector(sp.v, dt)
        _q.setFromUnitVectors(UP, _s.copy(sp.v).normalize())
        _m.compose(sp.p, _q, _s.setScalar(Math.min(1, sp.life * 2)))
        sm.setMatrixAt(n++, _m)
      }
      sm.count = n
      sm.instanceMatrix.needsUpdate = true
    }

    // Impact glow: fast expanding flash.
    glowAge.current += dt
    if (glow.current) {
      const t = glowAge.current / 0.45
      glow.current.visible = t < 1
      glow.current.scale.setScalar(0.3 + t * 1.6)
      glowMat.opacity = Math.max(0, 1 - t) ** 2
    }

    let flash = 0
    for (let i = active.current.length - 1; i >= 0; i--) {
      const a = active.current[i]
      a.age += dt
      const t = a.age / LIFE
      // Flicker: on, dim, on again, fade.
      const flick = t < 0.15 ? 1 : t < 0.3 ? 0.25 : t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5
      ;(a.mesh.material as MeshBasicMaterial).opacity = Math.max(0, flick)
      flash = Math.max(flash, flick)
      if (a.age >= LIFE) {
        g.remove(a.mesh)
        a.mesh.geometry.dispose()
        ;(a.mesh.material as MeshBasicMaterial).dispose()
        active.current.splice(i, 1)
      }
    }
    if (light.current) light.current.intensity = flash * 40
  })

  return (
    <>
      <group ref={group} />
      <instancedMesh ref={sparkMesh} args={[sparkGeo, sparkMat, MAX_SPARKS]} frustumCulled={false} />
      <mesh ref={glow} material={glowMat} visible={false}>
        <sphereGeometry args={[1, 16, 10]} />
      </mesh>
      <pointLight ref={light} color="#cfd8ff" intensity={0} distance={9} decay={1.6} />
    </>
  )
}
