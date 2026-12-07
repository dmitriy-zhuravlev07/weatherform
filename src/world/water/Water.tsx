import { useEffect, useMemo } from 'react'
import { Puffs, type PuffSpawn } from '../fx/Puffs'
import { registerGround } from '../weather/WeatherTools'
import { env } from '../../sim/env'
import type { Terrain } from '../terrain/terrain'
import { buildLake, buildStream, buildWaterfall } from './buildWater'
import { createWaterMaterial, createWaterfallMaterial } from './waterMaterial'

/** Lake, outlet channel, mountain stream, waterfall off the rim and the mist it dissolves into. */
export function Water({ terrain }: { terrain: Terrain }) {
  const lake = useMemo(() => buildLake(terrain), [terrain])
  const stream = useMemo(() => buildStream(terrain), [terrain])
  const fall = useMemo(() => buildWaterfall(terrain), [terrain])
  const waterMat = useMemo(createWaterMaterial, [])
  const fallMat = useMemo(createWaterfallMaterial, [])

  useEffect(
    () => () => {
      lake.dispose()
      stream.dispose()
      fall.geometry.dispose()
    },
    [lake, stream, fall],
  )
  useEffect(
    () => () => {
      waterMat.dispose()
      fallMat.dispose()
    },
    [waterMat, fallMat],
  )

  const { lip, bottom } = fall

  const spawnMist = useMemo(
    () => (o: PuffSpawn, r: () => number) => {
      const t = 0.45 + r() * 0.55 // along the lower half of the fall
      o.pos.set(
        lip.x + (bottom.x - lip.x) * t + (r() - 0.5) * 0.7,
        terrain.waterLevel + (bottom.y - terrain.waterLevel) * t,
        lip.z + (bottom.z - lip.z) * t + (r() - 0.5) * 0.7,
      )
      o.vel.set(lip.dx * 0.5 + (r() - 0.5) * 0.3, -0.6 - r() * 0.4, lip.dz * 0.5 + (r() - 0.5) * 0.3)
      o.size = 0.18 + r() * 0.2
    },
    [lip, bottom, terrain],
  )

  const spawnSpray = useMemo(
    () => (o: PuffSpawn, r: () => number) => {
      o.pos.set(lip.x + (r() - 0.5) * 0.5, terrain.waterLevel - 0.1 - r() * 0.3, lip.z + (r() - 0.5) * 0.5)
      o.vel.set(lip.dx * 0.6, -0.3 - r() * 0.3, lip.dz * 0.6)
      o.size = 0.06 + r() * 0.07
    },
    [lip, terrain],
  )

  return (
    <group>
      <mesh ref={registerGround} geometry={lake} material={waterMat} renderOrder={1} />
      <mesh geometry={stream} material={waterMat} renderOrder={1} />
      <mesh geometry={fall.geometry} material={fallMat} renderOrder={2} />
      <Puffs count={22} life={2.6} spawn={spawnMist} color="#f2f7fa" opacity={0.55} growth={3.2} windFactor={0.6} intensity={() => 1 - env.uIce.value} />
      <Puffs count={10} life={0.9} spawn={spawnSpray} color="#ffffff" opacity={0.7} growth={1.8} windFactor={0.3} intensity={() => 1 - env.uIce.value} />
    </group>
  )
}
