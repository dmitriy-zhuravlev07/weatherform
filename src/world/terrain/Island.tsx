import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial } from 'three'
import { buildIsland } from './buildIsland'
import { withWeather } from '../weather/surfaceWeather'
import { registerGround } from '../weather/WeatherTools'
import type { Terrain } from './terrain'
import type { GroundColorer } from './groundColor'

export function Island({ terrain, ground, wireframe = false }: { terrain: Terrain; ground: GroundColorer; wireframe?: boolean }) {
  const geo = useMemo(() => buildIsland(terrain, ground), [terrain, ground])
  const material = useMemo(
    () =>
      withWeather(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }), {
        dryable: true,
        dryAttr: 'aGrass',
        wetness: 0.38,
        seasonal: 'meadow',
      }),
    [],
  )

  useEffect(() => {
    material.wireframe = wireframe
  }, [material, wireframe])

  useEffect(
    () => () => {
      geo.top.dispose()
      geo.wall.dispose()
      geo.debris.dispose()
    },
    [geo],
  )
  useEffect(() => () => material.dispose(), [material])

  return (
    <group>
      <mesh ref={registerGround} geometry={geo.top} material={material} castShadow receiveShadow />
      <mesh geometry={geo.wall} material={material} castShadow receiveShadow />
      <mesh geometry={geo.debris} material={material} castShadow receiveShadow />
    </group>
  )
}
