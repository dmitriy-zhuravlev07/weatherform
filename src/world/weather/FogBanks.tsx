import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  type InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  Quaternion,
} from 'three'
import { env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { glslNoise } from '../../shaders/noise'
import type { Terrain } from '../terrain/terrain'
import { glslGround } from './heightMap'

const MAX_BANKS = 28
const PER_BANK = 6
const MAX = MAX_BANKS * PER_BANK

const vertex = /* glsl */ `
  attribute float aAlpha;
  attribute float aSeed;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  varying vec3 vWorld;
  void main() {
    vec3 center = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
    float size = length(instanceMatrix[0].xyz);
    // Camera-facing quad.
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 p = center + (right * position.x + up * position.y * 0.55) * size;
    vWorld = p;
    vUv = position.xy + 0.5;
    vAlpha = aAlpha;
    vSeed = aSeed;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`

const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAmbient;
  uniform vec3 uLightColor;
  uniform vec3 uFogColor;
  uniform sampler2D uHeightMap;
  uniform vec4 uAccumBounds;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  varying vec3 vWorld;
  ${glslNoise}
  ${glslGround}
  void main() {
    vec2 q = vUv - 0.5;
    float d = length(q * vec2(1.0, 1.6));
    float n = fbm2(vUv * 2.5 + vec2(uTime * 0.05, 0.0) + vSeed);
    float a = smoothstep(0.5, 0.05, d + (n - 0.5) * 0.35);
    // Soft contact with the ground instead of a hard intersection line.
    a *= smoothstep(0.0, 0.35, vWorld.y - groundAt(vWorld.xz));
    vec3 col = mix(uFogColor, vec3(1.0), 0.35) * (uAmbient * 0.9 + uLightColor * 0.3);
    gl_FragColor = vec4(col, a * vAlpha * 0.75);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Low ground-hugging fog clouds painted with the Fog tool. */
export function FogBanks({ terrain }: { terrain: Terrain }) {
  const mesh = useRef<InstancedMesh>(null)
  const { geometry, material, alpha } = useMemo(() => {
    const geometry = new PlaneGeometry(1, 1)
    const alpha = new InstancedBufferAttribute(new Float32Array(MAX), 1)
    alpha.setUsage(DynamicDrawUsage)
    const seeds = new Float32Array(MAX).map(() => Math.random() * 50)
    geometry.setAttribute('aAlpha', alpha)
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1))
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: env.uTime,
        uAmbient: env.uAmbient,
        uLightColor: env.uLightColor,
        uFogColor: env.uFogColor,
        uHeightMap: env.uHeightMap,
        uAccumBounds: env.uAccumBounds,
      },
    })
    return { geometry, material, alpha }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const tmp = useMemo(() => ({ m: new Matrix4(), p: new Vector3(), s: new Vector3(), q: new Quaternion() }), [])

  useFrame(() => {
    const im = mesh.current
    if (!im) return
    const t = env.uTime.value
    let n = 0
    for (const b of weather.fogBanks) {
      for (let k = 0; k < PER_BANK && n < MAX; k++) {
        const a = b.seed + k * 2.4
        const r = (k === 0 ? 0 : 0.45 + ((k * 0.37) % 0.5)) * b.r
        const x = b.x + Math.cos(a) * r + Math.sin(t * 0.2 + a) * 0.15
        const z = b.z + Math.sin(a) * r
        const g = Math.max(terrain.height(x, z), terrain.waterLevel)
        tmp.p.set(x, g + 0.2 + (k % 3) * 0.18, z)
        tmp.s.setScalar(b.r * (1.35 + (k % 2) * 0.5))
        tmp.m.compose(tmp.p, tmp.q, tmp.s)
        im.setMatrixAt(n, tmp.m)
        alpha.setX(n, b.appear)
        n++
      }
    }
    im.count = n
    im.instanceMatrix.needsUpdate = true
    alpha.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, MAX]} frustumCulled={false} renderOrder={5} />
}
