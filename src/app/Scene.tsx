import { useMemo } from 'react'
import { SimDriver } from '../sim/SimDriver'
import { createTerrain } from '../world/terrain/terrain'
import { ISLAND } from '../world/terrain/config'
import { Island } from '../world/terrain/Island'
import { Water } from '../world/water/Water'
import { Flora } from '../world/flora/Flora'
import { Village } from '../world/village/Village'
import { computeLayout } from '../world/layout'
import { Accumulation } from '../world/weather/Accumulation'
import { Clouds } from '../world/weather/Clouds'
import { Precipitation } from '../world/weather/Precipitation'
import { Lightning, type StrikeTarget } from '../world/weather/Lightning'
import { WeatherTools } from '../world/weather/WeatherTools'
import { bakeHeightMap } from '../world/weather/heightMap'
import { computeScatter } from '../world/flora/scatter'
import { createGroundColorer } from '../world/terrain/groundColor'
import { SkyDome } from '../world/sky/SkyDome'
import { DistantClouds } from '../world/sky/DistantClouds'
import { CameraRig } from './CameraRig'
import { CameraDirector } from './CameraDirector'
import { TouchZoom } from './TouchZoom'
import { Lights } from './Lights'
import { DevHooks } from './DevHooks'
import { Effects } from './Effects'
import { AtmosphereSync } from './AtmosphereSync'
import { CameraShake } from './CameraShake'
import { Fires } from '../world/weather/Fires'
import { WindFX } from '../world/weather/WindFX'
import { WindTrails } from '../world/weather/WindTrails'
import { FogBanks } from '../world/weather/FogBanks'
import { AudioDriver } from '../audio/AudioDriver'
import { Birds } from '../world/life/Birds'
import { Fish } from '../world/life/Fish'
import { Fireflies } from '../world/life/Fireflies'
import { Rainbow } from '../world/life/Rainbow'
import { Aurora } from '../world/life/Aurora'

export function Scene() {

  const terrain = useMemo(() => createTerrain(ISLAND.seed), [])
  useMemo(() => bakeHeightMap(terrain), [terrain])
  const layout = useMemo(() => computeLayout(terrain), [terrain])
  const scatter = useMemo(() => computeScatter(terrain, layout), [terrain, layout])
  const targets = useMemo<StrikeTarget[]>(
    () => [
      ...[...scatter.conifers, ...scatter.roundTrees, ...scatter.birches].map((t) => ({ x: t.x, y: t.y + 1.25 * t.scale, z: t.z, kind: 'tree' as const })),
      ...layout.houses.map((h) => ({ x: h.x, y: h.y + 0.06 + h.wallH + h.roofH, z: h.z, kind: 'house' as const })),
      { x: layout.windmill.x, y: layout.windmill.y + 1.85, z: layout.windmill.z, kind: 'mill' as const },
    ],
    [scatter, layout],
  )
  const ground = useMemo(() => createGroundColorer(terrain, layout, scatter), [terrain, layout, scatter])

  return (
    <>
      <SimDriver />
      <AtmosphereSync />
      <fog attach="fog" args={['#efe3d5', 70, 280]} />
      <SkyDome />
      <DistantClouds />
      <Lights />
      <Island terrain={terrain} ground={ground} />
      <Water terrain={terrain} />
      <Flora terrain={terrain} scatter={scatter} ground={ground} />
      <Village terrain={terrain} layout={layout} />
      <Accumulation />
      <Clouds />
      <Precipitation />
      <Lightning terrain={terrain} targets={targets} />
      <Fires />
      <WindFX />
      <Birds />
      <Fish terrain={terrain} />
      <Fireflies terrain={terrain} />
      <Rainbow />
      <Aurora />
      <WindTrails terrain={terrain} />
      <FogBanks terrain={terrain} />
      <CameraShake />
      <WeatherTools />
      <CameraRig />
      <CameraDirector />
      <TouchZoom />
      <Effects />
      <AudioDriver />
      {import.meta.env.DEV && <DevHooks />}
    </>
  )
}
