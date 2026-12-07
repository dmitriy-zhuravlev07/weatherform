import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { type Group, DoubleSide, MeshStandardMaterial, type PointLight, ShaderMaterial } from 'three'
import { env } from '../../sim/env'
import { Puffs, type PuffSpawn } from '../fx/Puffs'
import type { Layout } from '../layout'
import type { Terrain } from '../terrain/terrain'
import { buildVillage } from './buildVillage'
import { withWeather } from '../weather/surfaceWeather'
import { registerGround } from '../weather/WeatherTools'

/** Window panes & lanterns: dark glass by day, warm HDR glow (bloom) when lit. */
function createGlowMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uVillageLight: env.uVillageLight,
      uNight: env.uNight,
      uAmbient: env.uAmbient,
      uLightColor: env.uLightColor,
    },
    vertexShader: /* glsl */ `
      attribute float aRand;
      varying float vRand;
      void main() {
        vRand = aRand;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uVillageLight;
      uniform float uNight;
      uniform vec3 uAmbient;
      uniform vec3 uLightColor;
      varying float vRand;
      void main() {
        bool lantern = vRand < 0.0;
        float level = lantern ? uNight : uVillageLight;
        float threshold = lantern ? 0.35 : vRand;
        float on = smoothstep(threshold - 0.04, threshold + 0.04, level);
        vec3 glass = vec3(0.16, 0.22, 0.3) * (uAmbient * 0.8 + uLightColor * 0.25) + vec3(0.04);
        vec3 glow = vec3(1.0, 0.68, 0.34) * (lantern ? 3.2 : 2.4);
        gl_FragColor = vec4(mix(glass, glow, on), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

export function Village({ terrain, layout }: { terrain: Terrain; layout: Layout }) {
  const geo = useMemo(() => buildVillage(terrain, layout), [terrain, layout])
  const mats = useMemo(
    () => ({
      body: withWeather(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: DoubleSide }), {
        wetness: 0.3,
      }),
      glow: createGlowMaterial(),
    }),
    [],
  )

  useEffect(
    () => () => {
      geo.body.dispose()
      geo.glow.dispose()
      geo.boat.dispose()
      geo.millTower.dispose()
      geo.millCap.dispose()
      geo.millRotor.dispose()
    },
    [geo],
  )
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])

  // Windmill: head turns into the wind, rotor speed follows wind strength.
  const head = useRef<Group>(null)
  const rotor = useRef<Group>(null)
  const boat = useRef<Group>(null)
  const lights = useRef<(PointLight | null)[]>([])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const t = env.uTime.value
    const wind = env.uWindDir.value
    const ws = env.uWindStrength.value
    if (head.current) {
      const target = Math.atan2(-wind.x, -wind.z)
      let d = target - head.current.rotation.y
      d = Math.atan2(Math.sin(d), Math.cos(d))
      head.current.rotation.y += d * Math.min(1, dt * 0.8)
    }
    if (rotor.current) rotor.current.rotation.z -= dt * (0.25 + ws * 5.5)
    if (boat.current) {
      boat.current.position.y = terrain.waterLevel + 0.03 + Math.sin(t * 1.3) * 0.012 * (1 + ws * 2)
      boat.current.rotation.z = Math.sin(t * 1.1) * 0.04 * (0.5 + ws * 2)
      boat.current.rotation.x = Math.sin(t * 0.8 + 1) * 0.025 * (0.5 + ws * 2)
    }
    const night = env.uNight.value
    lights.current.forEach((l, i) => {
      if (l) l.intensity = Math.max(0, (night - 0.3) / 0.7) * 1.6 * (1 + 0.04 * Math.sin(t * 9 + i * 3))
    })
  })

  const chimneys = geo.chimneys
  const spawnSmoke = useMemo(
    () => (o: PuffSpawn, r: () => number, slot: number) => {
      const c = chimneys[slot % chimneys.length]
      o.pos.set(c.x + (r() - 0.5) * 0.04, c.y + 0.02, c.z + (r() - 0.5) * 0.04)
      o.vel.set((r() - 0.5) * 0.04, 0.22 + r() * 0.1, (r() - 0.5) * 0.04)
      o.size = 0.045 + r() * 0.03
    },
    [chimneys],
  )

  const { boat: boatSpot } = layout
  const lampLights = geo.lampLights.slice(0, 2)

  return (
    <group>
      <mesh ref={registerGround} geometry={geo.body} material={mats.body} castShadow receiveShadow />
      <mesh geometry={geo.glow} material={mats.glow} />
      <mesh ref={registerGround} geometry={geo.millTower} material={mats.body} castShadow receiveShadow />
      <group ref={head} position={geo.millHub}>
        <mesh geometry={geo.millCap} material={mats.body} castShadow receiveShadow />
        <group position={[0, 0, 0.3]}>
          <group ref={rotor}>
            <mesh geometry={geo.millRotor} material={mats.body} castShadow />
          </group>
        </group>
      </group>
      <group ref={boat} position={[boatSpot.x, terrain.waterLevel, boatSpot.z]} rotation-y={boatSpot.rot}>
        <mesh geometry={geo.boat} material={mats.body} castShadow />
      </group>
      {lampLights.map((p, i) => (
        <pointLight
          key={i}
          ref={(l) => {
            lights.current[i] = l
          }}
          position={p}
          color="#ffb46b"
          intensity={0}
          distance={3.2}
          decay={2}
        />
      ))}
      {chimneys.length > 0 && (
        <Puffs
          count={chimneys.length * 7}
          life={3.4}
          spawn={spawnSmoke}
          color="#e9e6e2"
          opacity={0.7}
          growth={4}
          windFactor={1.2}
          intensity={() => 0.45 + 0.55 * env.uNight.value}
        />
      )}
    </group>
  )
}
