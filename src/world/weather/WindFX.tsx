import { useEffect, useMemo } from 'react'
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, ShaderMaterial } from 'three'
import { env } from '../../sim/env'
import { mulberry32 } from '../../utils/math'
import { glslGround } from './heightMap'

const STREAKS = 90
const LEAVES = 160

const shared = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWindDir;
  uniform float uWindStrength;
  uniform float uAutumn;
  uniform sampler2D uHeightMap;
  uniform vec4 uAccumBounds;
  ${glslGround}
`

const streakVertex = /* glsl */ `
  ${shared}
  attribute vec4 aRand;
  varying float vAlpha;
  varying float vU;
  void main() {
    float show = step(aRand.w, pow(uWindStrength, 1.4) * 0.95);
    if (show < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 dir = normalize(uWindDir.xz + 1e-4);
    vec2 perp = vec2(-dir.y, dir.x);
    float L = 26.0;
    float speed = 3.0 + uWindStrength * 9.0;
    float t = fract(aRand.z + uTime * speed / L);
    vec2 c = dir * (t - 0.5) * L + perp * (aRand.x - 0.5) * 20.0;
    float g = max(groundAt(c), 0.0);
    float y = g + 0.4 + aRand.y * 2.8;
    float len = 1.0 + aRand.y * 1.6 + uWindStrength;
    float u = position.x; // -0.5..0.5 along the streak
    vec3 p = vec3(c.x, y, c.y) + vec3(dir.x, 0.0, dir.y) * u * len;
    p.y += sin(u * 4.0 + uTime * 3.0 + aRand.x * 30.0) * 0.12;
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(vec3(dir.x, 0.0, dir.y), toCam));
    p += side * position.y * 0.03;
    vU = u + 0.5;
    vAlpha = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.85, 1.0, t));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`

const streakFragment = /* glsl */ `
  uniform vec3 uAmbient;
  uniform float uWindStrength;
  varying float vAlpha;
  varying float vU;
  void main() {
    // Bright head, fading tail.
    float a = smoothstep(0.0, 0.85, vU) * (1.0 - smoothstep(0.9, 1.0, vU)) * vAlpha * (0.18 + 0.25 * uWindStrength);
    gl_FragColor = vec4(vec3(1.0) * (uAmbient + 0.35), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const leafVertex = /* glsl */ `
  ${shared}
  attribute vec4 aRand;
  varying vec3 vColor;
  varying float vShade;
  void main() {
    // Strong wind whips leaves up any time; in autumn a few drift down even in a breeze.
    float show = step(aRand.w, max((uWindStrength - 0.4) * 1.7, uAutumn * (0.25 + uWindStrength * 0.6)));
    if (show < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 dir = normalize(uWindDir.xz + 1e-4);
    vec2 perp = vec2(-dir.y, dir.x);
    float L = 24.0;
    float speed = 2.0 + uWindStrength * 6.0;
    float t = fract(aRand.z + uTime * speed / L);
    float wob = sin(uTime * 2.3 + aRand.x * 40.0);
    vec2 c = dir * (t - 0.5) * L + perp * ((aRand.x - 0.5) * 18.0 + wob * 0.6);
    float g = groundAt(c);
    if (g < -5.0) { g = -2.0 - t * 4.0; }
    float y = g + 0.15 + abs(sin(uTime * (1.5 + aRand.y * 2.0) + aRand.y * 20.0)) * (0.4 + aRand.y * 1.4);
    // Tumbling quad.
    float a1 = uTime * (3.0 + aRand.y * 5.0) + aRand.x * 10.0;
    float a2 = uTime * (2.0 + aRand.z * 4.0);
    vec3 q = position * 0.07;
    q = vec3(q.x, q.y * cos(a1), q.y * sin(a1));
    q = vec3(q.x * cos(a2) - q.z * sin(a2), q.y, q.x * sin(a2) + q.z * cos(a2));
    vec3 p = vec3(c.x, y, c.y) + q;
    float k = fract(aRand.w * 7.0);
    vColor = k < 0.4 - uAutumn * 0.35 ? vec3(0.42, 0.62, 0.25) : k < 0.7 ? vec3(0.9, 0.62, 0.2) : vec3(0.78, 0.32, 0.14);
    vShade = 0.75 + 0.25 * cos(a1);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`

const leafFragment = /* glsl */ `
  uniform vec3 uAmbient;
  uniform vec3 uLightColor;
  varying vec3 vColor;
  varying float vShade;
  void main() {
    gl_FragColor = vec4(vColor * (uAmbient * 0.8 + uLightColor * 0.35) * vShade, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function build(base: PlaneGeometry, n: number, seed: number) {
  const g = new InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position)
  const rand = mulberry32(seed)
  const r = new Float32Array(n * 4)
  for (let i = 0; i < n * 4; i++) r[i] = rand()
  g.setAttribute('aRand', new InstancedBufferAttribute(r, 4))
  g.instanceCount = n
  return g
}

/** Visible wind: airy streaks that scale with wind strength, and leaves tumbling across in strong wind. */
export function WindFX() {
  const parts = useMemo(() => {
    const strip = new PlaneGeometry(1, 1, 12, 1)
    const leaf = new PlaneGeometry(1, 0.6)
    const uniforms = () => ({
      uTime: env.uTime,
      uWindDir: env.uWindDir,
      uWindStrength: env.uWindStrength,
      uAutumn: env.uAutumn,
      uHeightMap: env.uHeightMap,
      uAccumBounds: env.uAccumBounds,
      uAmbient: env.uAmbient,
      uLightColor: env.uLightColor,
    })
    return {
      strip,
      leaf,
      streaks: build(strip, STREAKS, 31),
      leaves: build(leaf, LEAVES, 57),
      streakMat: new ShaderMaterial({
        vertexShader: streakVertex,
        fragmentShader: streakFragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: uniforms(),
      }),
      leafMat: new ShaderMaterial({ vertexShader: leafVertex, fragmentShader: leafFragment, side: DoubleSide, uniforms: uniforms() }),
    }
  }, [])

  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose()), [parts])

  return (
    <>
      <mesh geometry={parts.streaks} material={parts.streakMat} frustumCulled={false} renderOrder={4} />
      <mesh geometry={parts.leaves} material={parts.leafMat} frustumCulled={false} />
    </>
  )
}
