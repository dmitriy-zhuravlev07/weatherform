import { useEffect, useMemo } from 'react'
import {
  type BufferGeometry,
  CylinderGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  ShaderMaterial,
} from 'three'
import { MAX_CLOUDS, env } from '../../sim/env'
import { glslNoise } from '../../shaders/noise'
import { mulberry32 } from '../../utils/math'
import { glslGround } from './heightMap'

const PER_CLOUD = 700
const SPLASH_PER_CLOUD = 160

const common = /* glsl */ `
  #define MAX_CLOUDS ${MAX_CLOUDS}
  uniform vec4 uClouds[MAX_CLOUDS];
  uniform vec4 uCloudsB[MAX_CLOUDS];
  uniform float uTime;
  uniform vec3 uWindDir;
  uniform float uWindStrength;
  uniform float uSnow;
  uniform sampler2D uHeightMap;
  uniform vec4 uAccumBounds;
  ${glslGround}
`

const commonUniforms = () => ({
  uClouds: env.uClouds,
  uCloudsB: env.uCloudsB,
  uTime: env.uTime,
  uWindDir: env.uWindDir,
  uWindStrength: env.uWindStrength,
  uSnow: env.uSnow,
  uHeightMap: env.uHeightMap,
  uAccumBounds: env.uAccumBounds,
  uAmbient: env.uAmbient,
  uLightColor: env.uLightColor,
  uFlash: env.uFlash,
  uFogColor: env.uFogColor,
  uFogNear: env.uFogNear,
  uFogFar: env.uFogFar,
})

const fogFrag = /* glsl */ `
  uniform vec3 uAmbient;
  uniform vec3 uLightColor;
  uniform float uFlash;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
`

// ─── Drops & flakes ─────────────────────────────────────────────────────────

const dropVertex = /* glsl */ `
  ${common}
  attribute vec4 aRand;
  attribute float aSlot;
  varying float vAlpha;
  varying float vSnow;
  varying vec2 vUv;
  varying float vDepth;

  void main() {
    int i = int(aSlot);
    vec4 c = uClouds[i];
    float baseY = uCloudsB[i].x - 0.2;
    float visible = step(aRand.w, c.w);
    float snow = step(fract(aRand.x * 13.7), uSnow);
    vSnow = snow;
    if (visible < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

    float ang = aRand.x * 6.2831853;
    float r = sqrt(aRand.y) * c.z * 0.8;
    vec2 xz = c.xy + vec2(cos(ang), sin(ang)) * r;
    float ground = groundAt(xz);
    float H = baseY - max(ground, -9.0);
    float speed = mix(10.0, 1.2, snow) * (1.0 + uWindStrength * 0.3);
    float t = fract(aRand.z + uTime * speed / max(H, 1.0));
    float fall = t * H;
    vec3 p = vec3(xz.x, baseY - fall, xz.y);
    float slant = mix(0.18, 0.5, snow) * uWindStrength;
    // Drift grows with fall distance; the impact point stays put so splashes line up.
    p.xz += uWindDir.xz * slant * (fall - H);
    p.x += snow * sin(uTime * 1.3 + aRand.x * 40.0) * 0.16;
    p.z += snow * cos(uTime * 1.1 + aRand.y * 40.0) * 0.16;

    vec3 vdir = normalize(vec3(uWindDir.x * slant, -1.0, uWindDir.z * slant));
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(vdir, toCam));
    vec3 up = normalize(cross(toCam, side));
    vec3 world = snow > 0.5
      ? p + (side * position.x + up * position.y) * 0.055
      : p + side * position.x * 0.022 + vdir * (position.y + 0.5) * 0.5;

    vAlpha = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.97, 1.0, t)) * smoothstep(0.0, 0.4, c.w);
    vUv = position.xy + 0.5;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const dropFragment = /* glsl */ `
  ${fogFrag}
  varying float vAlpha;
  varying float vSnow;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec3 lit = uAmbient * 0.9 + uLightColor * 0.25 + vec3(uFlash * 1.5);
    float a;
    vec3 col;
    if (vSnow > 0.5) {
      float d = length(vUv - 0.5);
      a = smoothstep(0.5, 0.12, d);
      col = vec3(1.0) * (lit + 0.3);
    } else {
      a = 0.6 * smoothstep(0.0, 0.25, vUv.y) * (1.0 - abs(vUv.x - 0.5) * 1.6);
      col = vec3(0.8, 0.87, 0.96) * (lit + 0.2);
    }
    col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, vDepth));
    gl_FragColor = vec4(col, a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ─── Splashes (rain hitting the ground / water) ─────────────────────────────

const splashVertex = /* glsl */ `
  ${common}
  attribute vec4 aRand;
  attribute float aSlot;
  varying float vLife;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    int i = int(aSlot);
    vec4 c = uClouds[i];
    float visible = step(aRand.w, c.w) * (1.0 - uSnow);
    // Each splash re-rolls its spot every cycle.
    float cycle = uTime * 2.2 + aRand.z * 10.0;
    float k = floor(cycle);
    float life = fract(cycle);
    float ang = fract(aRand.x + k * 0.618) * 6.2831853;
    float r = sqrt(fract(aRand.y + k * 0.381)) * c.z * 0.75;
    vec2 xz = c.xy + vec2(cos(ang), sin(ang)) * r;
    float g = groundAt(xz);
    if (visible < 0.5 || g < -5.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 p = vec3(xz.x, g + 0.02, xz.y);
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    float s = 0.05 + life * 0.09;
    vec3 world = p + side * position.x * s * 1.6 + vec3(0.0, 1.0, 0.0) * (position.y + 0.5) * s;
    vLife = life;
    vUv = position.xy + 0.5;
    vAlpha = smoothstep(0.0, 0.5, c.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`

const splashFragment = /* glsl */ `
  ${fogFrag}
  varying float vLife;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    // A little crown: two arcs splaying outward.
    vec2 q = vec2((vUv.x - 0.5) * 2.0, vUv.y);
    float crown = smoothstep(0.18, 0.0, abs(length(q - vec2(0.0, -0.1)) - 0.55 - vLife * 0.3)) * step(0.05, vUv.y);
    float a = crown * (1.0 - vLife) * 0.7 * vAlpha;
    vec3 col = vec3(0.92, 0.96, 1.0) * (uAmbient + uLightColor * 0.35 + vec3(uFlash));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ─── Rain shafts (the grey veil under a raining cloud) ──────────────────────

const shaftVertex = /* glsl */ `
  ${common}
  attribute float aSlot;
  varying float vH;
  varying float vAlpha;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  void main() {
    int i = int(aSlot);
    vec4 c = uClouds[i];
    float top = uCloudsB[i].x - 0.1;
    float bottom = max(groundAt(c.xy), -6.0);
    float h = position.y + 0.5; // 0 bottom .. 1 top
    float y = mix(bottom, top, h);
    float slant = 0.18 * uWindStrength;
    vec2 xz = c.xy + position.xz * c.z * mix(0.8, 0.95, h) + uWindDir.xz * slant * (y - top);
    vWorld = vec3(xz.x, y, xz.y);
    vNormalW = normalize(vec3(position.x, 0.0, position.z));
    vH = h;
    vAlpha = c.w * (1.0 - uSnow * 0.6);
    gl_Position = c.w < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`

const shaftFragment = /* glsl */ `
  ${fogFrag}
  uniform float uTime;
  varying float vH;
  varying float vAlpha;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  ${glslNoise}
  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    float edge = 1.0 - abs(dot(V, vNormalW));
    float streak = fbm2(vec2(atan(vNormalW.z, vNormalW.x) * 6.0, vWorld.y * 0.6 + uTime * 2.5));
    // Soft veil: densest facing the camera, dissolving at the silhouette, top and bottom.
    float face = 1.0 - edge;
    float a = vAlpha * 0.11 * smoothstep(0.0, 0.6, face) * smoothstep(0.0, 0.18, vH) * (1.0 - smoothstep(0.7, 1.0, vH)) * (0.4 + 0.9 * streak);
    vec3 col = vec3(0.62, 0.66, 0.72) * (uAmbient + uLightColor * 0.25 + vec3(uFlash));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function instanced(b: BufferGeometry, perSlot: number, seed: number, withRand = true) {
  const g = new InstancedBufferGeometry()
  g.index = b.index
  g.setAttribute('position', b.attributes.position)
  const n = perSlot * MAX_CLOUDS
  const rand = mulberry32(seed)
  const slot = new Float32Array(n)
  for (let i = 0; i < n; i++) slot[i] = Math.floor(i / perSlot)
  g.setAttribute('aSlot', new InstancedBufferAttribute(slot, 1))
  if (withRand) {
    const r = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) r[i] = rand()
    g.setAttribute('aRand', new InstancedBufferAttribute(r, 4))
  }
  g.instanceCount = n
  return g
}

/** GPU rain/snow + ground splashes + rain shafts, all positioned from the shared cloud uniforms. */
export function Precipitation() {
  const parts = useMemo(() => {
    const quad = new PlaneGeometry(1, 1)
    const drops = instanced(quad, PER_CLOUD, 777)
    const splashes = instanced(quad, SPLASH_PER_CLOUD, 999)
    const cyl = new CylinderGeometry(1, 1, 1, 18, 1, true)
    const shafts = instanced(cyl, 1, 1, false)
    const dropMat = new ShaderMaterial({
      vertexShader: dropVertex,
      fragmentShader: dropFragment,
      transparent: true,
      depthWrite: false,
      uniforms: commonUniforms(),
    })
    const splashMat = new ShaderMaterial({
      vertexShader: splashVertex,
      fragmentShader: splashFragment,
      transparent: true,
      depthWrite: false,
      uniforms: commonUniforms(),
    })
    const shaftMat = new ShaderMaterial({
      vertexShader: shaftVertex,
      fragmentShader: shaftFragment,
      transparent: true,
      depthWrite: false,
      uniforms: commonUniforms(),
    })
    return { drops, splashes, shafts, dropMat, splashMat, shaftMat, quad, cyl }
  }, [])

  useEffect(
    () => () => {
      Object.values(parts).forEach((p) => (p as { dispose: () => void }).dispose())
    },
    [parts],
  )

  return (
    <>
      <mesh geometry={parts.shafts} material={parts.shaftMat} frustumCulled={false} renderOrder={2} />
      <mesh geometry={parts.drops} material={parts.dropMat} frustumCulled={false} renderOrder={3} />
      <mesh geometry={parts.splashes} material={parts.splashMat} frustumCulled={false} renderOrder={3} />
    </>
  )
}
