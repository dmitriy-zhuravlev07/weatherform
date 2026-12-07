import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { env } from '../../sim/env'
import { Color, CylinderGeometry, MeshStandardMaterial } from 'three'
import { mulberry32 } from '../../utils/math'
import type { GroundColorer } from '../terrain/groundColor'
import type { Terrain } from '../terrain/terrain'
import {
  birch,
  bush,
  conifer,
  fern,
  flowerHead,
  flowerStem,
  grassTuft,
  lilyPad,
  log,
  mushroom,
  reeds,
  rock,
  roundTree,
  stump,
} from './floraGeometries'
import { Instanced } from './Instanced'
import type { Placement, Scatter } from './scatter'
import { createWindMaterial } from './windMaterial'
import { withWeather } from '../weather/surfaceWeather'

function byVariant(items: Placement[], n: number) {
  const out: Placement[][] = Array.from({ length: n }, () => [])
  for (const it of items) out[it.variant % n].push(it)
  return out
}

/** Subtle per-instance lightness / warmth variation so copies of a model don't read as clones. */
function tints(items: Placement[], seed: number, amount = 0.14) {
  const rand = mulberry32(seed)
  return items.map(() => {
    const l = 1 - amount / 2 + rand() * amount
    const w = (rand() - 0.5) * 2
    return new Color(l * (1 + w * 0.05), l, l * (1 - w * 0.07))
  })
}

const FLOWER_COLORS = ['#fff6e8', '#ffd84d', '#f49ac1', '#b9a4f2', '#ff8a65'].map((c) => new Color(c))

export function Flora({ terrain, scatter, ground }: { terrain: Terrain; scatter: Scatter; ground: GroundColorer }) {
  const geo = useMemo(
    () => ({
      conifer: [conifer(11), conifer(23), conifer(37)],
      round: [roundTree(5), roundTree(17), roundTree(29)],
      birch: [birch(3), birch(41)],
      bush: [bush(7), bush(19), bush(31)],
      rock: [rock(2), rock(13), rock(47), rock(59)],
      grass: [grassTuft(1, 0), grassTuft(2, 1), grassTuft(3, 2), grassTuft(4, 3)],
      fern: [fern(8), fern(21)],
      reeds: [reeds(6), reeds(15)],
      lily: [lilyPad(4, false), lilyPad(9, false), lilyPad(12, true)],
      log: [log(3), log(8)],
      stump: [stump(5), stump(10)],
      mushroom: [mushroom(1), mushroom(2)],
      stem: flowerStem(),
      head: flowerHead(),
      stone: new CylinderGeometry(0.1, 0.11, 0.04, 6).translate(0, 0.01, 0),
    }),
    [],
  )

  const mats = useMemo(
    () => ({
      tree: withWeather(createWindMaterial({ height: 1.6, amount: 0.34, flutter: 0.01 }), { upBias: 0.3, dryable: true, dryAttr: 'aFoliage', wetness: 0.25, seasonal: 'deciduous' }),
      conifer: withWeather(createWindMaterial({ height: 1.6, amount: 0.26, flutter: 0.006 }), { upBias: 0.45, dryable: true, dryAttr: 'aFoliage', wetness: 0.25, seasonal: 'evergreen' }),
      bush: withWeather(createWindMaterial({ height: 0.5, amount: 0.09, flutter: 0.008 }), { upBias: 0.4, dryable: true, dryAttr: 'aFoliage', wetness: 0.25, seasonal: 'shrub' }),
      grass: withWeather(createWindMaterial({ height: 0.35, amount: 0.2, flutter: 0.005, doubleSide: true, flat: false }), { upBias: 1, dryable: true, wetness: 0.3, seasonal: 'meadow' }),
      reeds: createWindMaterial({ height: 0.5, amount: 0.1, doubleSide: true }),
      flower: withWeather(createWindMaterial({ height: 0.2, amount: 0.07 }), { upBias: 1, shrinkOutOfSeason: true }),
      still: withWeather(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), { wetness: 0.4 }),
      stone: withWeather(new MeshStandardMaterial({ color: '#cfc4ae', flatShading: true, roughness: 1 }), { wetness: 0.4 }),
    }),
    [],
  )

  useEffect(
    () => () => {
      Object.values(geo)
        .flat()
        .forEach((g) => g.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    },
    [geo, mats],
  )

  const groups = useMemo(() => {
    const g = {
      conifer: byVariant(scatter.conifers, 3),
      round: byVariant(scatter.roundTrees, 3),
      birch: byVariant(scatter.birches, 2),
      bush: byVariant(scatter.bushes, 3),
      rock: byVariant(scatter.rocks, 4),
      grass: byVariant(scatter.grass, 4),
      fern: byVariant(scatter.ferns, 2),
      reeds: byVariant(scatter.reeds, 2),
      lily: byVariant(scatter.lilies, 3),
      log: byVariant(scatter.logs, 2),
      stump: byVariant(scatter.stumps, 2),
      mushroom: byVariant(scatter.mushrooms, 2),
      pebble: byVariant(scatter.pebbles, 4),
    }
    return g
  }, [scatter])

  // Grass takes the exact ground color under it, so tufts melt into the terrain.
  const grassColors = useMemo(
    () =>
      groups.grass.map((items, k) => {
        const rand = mulberry32(k * 97 + 5)
        return items.map((p) => {
          const c = ground(p.x, p.z, p.y, 0, terrain.sample(p.x, p.z)).color.clone()
          return c.multiplyScalar(0.92 + rand() * 0.16)
        })
      }),
    [groups, ground, terrain],
  )

  const tint = useMemo(
    () => ({
      conifer: groups.conifer.map((g, i) => tints(g, 100 + i)),
      round: groups.round.map((g, i) => tints(g, 200 + i)),
      birch: groups.birch.map((g, i) => tints(g, 300 + i)),
      bush: groups.bush.map((g, i) => tints(g, 400 + i)),
      fern: groups.fern.map((g, i) => tints(g, 500 + i, 0.2)),
    }),
    [groups],
  )

  const flowerColors = useMemo(() => scatter.flowers.map((f) => FLOWER_COLORS[f.variant % FLOWER_COLORS.length]), [scatter])

  // Lily pads disappear under the ice.
  const lilies = useRef<Group>(null)
  useFrame(() => {
    if (lilies.current) lilies.current.visible = env.uIce.value < 0.35
  })

  const k = (p: string, i: number, items: Placement[]) => `${p}${i}-${items.length}-${terrain.seed}`

  return (
    <group>
      {groups.conifer.map((items, i) => (
        <Instanced key={k('c', i, items)} geometry={geo.conifer[i]} material={mats.conifer} items={items} colors={tint.conifer[i]} />
      ))}
      {groups.round.map((items, i) => (
        <Instanced key={k('r', i, items)} geometry={geo.round[i]} material={mats.tree} items={items} colors={tint.round[i]} />
      ))}
      {groups.birch.map((items, i) => (
        <Instanced key={k('b', i, items)} geometry={geo.birch[i]} material={mats.tree} items={items} colors={tint.birch[i]} />
      ))}
      {groups.bush.map((items, i) => (
        <Instanced key={k('u', i, items)} geometry={geo.bush[i]} material={mats.bush} items={items} colors={tint.bush[i]} />
      ))}
      {groups.rock.map((items, i) => (
        <Instanced key={k('k', i, items)} geometry={geo.rock[i]} material={mats.still} items={items} />
      ))}
      {groups.pebble.map((items, i) => (
        <Instanced key={k('p', i, items)} geometry={geo.rock[i]} material={mats.still} items={items} castShadow={false} />
      ))}
      {groups.grass.map((items, i) => (
        <Instanced
          key={k('g', i, items)}
          geometry={geo.grass[i]}
          material={mats.grass}
          items={items}
          colors={grassColors[i]}
          castShadow={false}
        />
      ))}
      {groups.fern.map((items, i) => (
        <Instanced key={k('f', i, items)} geometry={geo.fern[i]} material={mats.bush} items={items} colors={tint.fern[i]} castShadow={false} />
      ))}
      {groups.reeds.map((items, i) => (
        <Instanced key={k('e', i, items)} geometry={geo.reeds[i]} material={mats.reeds} items={items} castShadow={false} />
      ))}
      <group ref={lilies}>
        {groups.lily.map((items, i) => (
          <Instanced key={k('l', i, items)} geometry={geo.lily[i]} material={mats.still} items={items} castShadow={false} />
        ))}
      </group>
      {groups.log.map((items, i) => (
        <Instanced key={k('o', i, items)} geometry={geo.log[i]} material={mats.still} items={items} />
      ))}
      {groups.stump.map((items, i) => (
        <Instanced key={k('s', i, items)} geometry={geo.stump[i]} material={mats.still} items={items} />
      ))}
      {groups.mushroom.map((items, i) => (
        <Instanced key={k('m', i, items)} geometry={geo.mushroom[i]} material={mats.still} items={items} castShadow={false} />
      ))}
      <Instanced key={k('fs', 0, scatter.flowers)} geometry={geo.stem} material={mats.flower} items={scatter.flowers} castShadow={false} />
      <Instanced
        key={k('fh', 0, scatter.flowers)}
        geometry={geo.head}
        material={mats.flower}
        items={scatter.flowers}
        colors={flowerColors}
        castShadow={false}
      />
      <Instanced key={k('st', 0, scatter.stones)} geometry={geo.stone} material={mats.stone} items={scatter.stones} castShadow={false} />
    </group>
  )
}
