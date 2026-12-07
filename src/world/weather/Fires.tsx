import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { PointLight } from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { Puffs, type PuffSpawn } from '../fx/Puffs'

const SLOTS = 4

/** One fire slot: flames + smoke that follow weather.fires[slot] (invisible when empty). */
function FireSlot({ slot }: { slot: number }) {
  const spawnFlame = useMemo(
    () => (o: PuffSpawn, r: () => number) => {
      const f = weather.fires[slot]
      if (!f) {
        o.pos.set(0, -100, 0)
        o.vel.set(0, 0, 0)
        o.size = 0.001
        return
      }
      const k = f.size
      o.pos.set(f.x + (r() - 0.5) * 0.4 * k * f.strength, f.y + 0.05, f.z + (r() - 0.5) * 0.4 * k * f.strength)
      o.vel.set((r() - 0.5) * 0.15, (0.5 + r() * 0.5) * Math.sqrt(k), (r() - 0.5) * 0.15)
      o.size = (0.06 + r() * 0.08) * (0.4 + f.strength * 0.8) * k
    },
    [slot],
  )
  const spawnSmoke = useMemo(
    () => (o: PuffSpawn, r: () => number) => {
      const f = weather.fires[slot]
      if (!f) {
        o.pos.set(0, -100, 0)
        o.vel.set(0, 0, 0)
        o.size = 0.001
        return
      }
      o.pos.set(f.x + (r() - 0.5) * 0.2 * f.size, f.y + 0.4 * f.size + r() * 0.3, f.z + (r() - 0.5) * 0.2 * f.size)
      o.vel.set((r() - 0.5) * 0.08, 0.45 + r() * 0.25, (r() - 0.5) * 0.08)
      o.size = (0.08 + r() * 0.06) * f.size
    },
    [slot],
  )
  const strength = () => weather.fires[slot]?.strength ?? 0
  return (
    <>
      <Puffs
        count={26}
        life={0.7}
        spawn={spawnFlame}
        color="#ff8a2a"
        emissive="#ff7a1a"
        emissiveIntensity={3.2}
        opacity={0.9}
        growth={0.3}
        windFactor={0.6}
        lift={0.8}
        intensity={() => Math.min(1, strength() * 1.5)}
      />
      <Puffs
        count={16}
        life={3.2}
        spawn={spawnSmoke}
        color="#5d5650"
        opacity={0.55}
        growth={5}
        windFactor={1.3}
        intensity={() => Math.min(1, strength() * 1.2 + (strength() > 0 ? 0.2 : 0))}
      />
    </>
  )
}

/** Wildfires started by lightning; rain puts them out (simulated in weather.ts). */
export function Fires() {
  const light = useRef<PointLight>(null)
  useFrame(() => {
    const l = light.current
    if (!l) return
    let best = weather.fires[0]
    for (const f of weather.fires) if (f.strength > (best?.strength ?? 0)) best = f
    if (!best) {
      l.intensity = 0
      return
    }
    const t = env.uTime.value
    l.position.set(best.x, best.y + 0.4, best.z)
    l.intensity = best.strength * best.size * (2.2 + Math.sin(t * 17) * 0.4 + Math.sin(t * 29) * 0.3)
  })
  return (
    <>
      {Array.from({ length: SLOTS }, (_, i) => (
        <FireSlot key={i} slot={i} />
      ))}
      <pointLight ref={light} color="#ff9440" intensity={0} distance={4} decay={1.8} />
    </>
  )
}
