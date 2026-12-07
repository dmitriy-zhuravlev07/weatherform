import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BufferGeometry,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  Vector4,
} from 'three'
import { MAX_CLOUDS, env } from '../../sim/env'
import { weather } from '../../sim/weather'
import { clamp } from '../../utils/math'

const SIZE = 128

const fragment = /* glsl */ `
  uniform sampler2D uPrev;
  uniform vec4 uClouds[${MAX_CLOUDS}];
  uniform vec4 uBounds;
  uniform float uDt;
  uniform float uSnow;
  uniform float uDry;
  uniform float uMelt;
  uniform vec4 uScorch;
  varying vec2 vUv;
  void main() {
    vec2 world = uBounds.xy + vUv * uBounds.zw;
    float precip = 0.0;
    for (int i = 0; i < ${MAX_CLOUDS}; i++) {
      vec4 c = uClouds[i];
      float d = length(world - c.xy);
      precip = max(precip, c.w * (1.0 - smoothstep(c.z * 0.45, c.z * 0.95, d)));
    }
    vec4 a = texture2D(uPrev, vUv);
    float wet = a.r;
    float snow = a.g;
    snow += precip * uSnow * uDt * 0.07;
    wet += precip * (1.0 - uSnow) * uDt * 0.22;
    float m = min(snow, uMelt * uDt);
    snow -= m;
    wet += m * 1.2;
    wet -= uDry * uDt;
    // Scorch marks from lightning: painted once, fade slowly (faster in rain).
    float burn = a.b - uDt * (0.006 + precip * 0.03 + uDry * 0.3);
    burn = max(burn, uScorch.w * (1.0 - smoothstep(uScorch.z * 0.3, uScorch.z, length(world - uScorch.xy))));
    gl_FragColor = vec4(clamp(wet, 0.0, 1.0), clamp(snow, 0.0, 1.0), clamp(burn, 0.0, 1.0), 1.0);
  }
`

/**
 * Top-down wetness/snow map over the island, integrated on the GPU every frame
 * (ping-pong render targets). Surfaces sample it through `withWeather`.
 */
export function Accumulation() {
  const gl = useThree((s) => s.gl)

  const sim = useMemo(() => {
    const opts = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }
    const targets = [new WebGLRenderTarget(SIZE, SIZE, opts), new WebGLRenderTarget(SIZE, SIZE, opts)]
    const material = new ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: fragment,
      uniforms: {
        uPrev: { value: targets[0].texture },
        uClouds: env.uClouds,
        uBounds: env.uAccumBounds,
        uDt: { value: 0 },
        uSnow: env.uSnow,
        uDry: { value: 0.02 },
        uMelt: { value: 0 },
        uScorch: { value: new Vector4() },
      },
      depthTest: false,
      depthWrite: false,
    })
    // Fullscreen triangle.
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    geo.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
    const scene = new Scene()
    const quad = new Mesh(geo, material)
    quad.frustumCulled = false
    scene.add(quad)
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    // Clear both targets to zero.
    for (const t of targets) {
      gl.setRenderTarget(t)
      gl.setClearColor(0x000000, 0)
      gl.clear()
    }
    gl.setRenderTarget(null)
    return { targets, material, scene, camera, geo, read: 0 }
  }, [gl])

  useEffect(
    () => () => {
      sim.targets.forEach((t) => t.dispose())
      sim.material.dispose()
      sim.geo.dispose()
    },
    [sim],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const cur = weather.current
    const sunUp = clamp(env.uSunDir.value.y * 3, 0, 1)
    const u = sim.material.uniforms
    u.uDt.value = dt
    u.uDry.value = 0.006 + 0.02 * sunUp * (1 - env.uOvercast.value) + 0.05 * env.uHeat.value + 0.01 * cur.wind + (weather.clearing > 0 ? 0.6 : 0)
    u.uMelt.value = Math.max(0, weather.temperature - 0.5) * 0.004 * (0.5 + sunUp) + env.uHeat.value * 0.02 + (weather.clearing > 0 ? 0.6 : 0)
    const sc = weather.scorches.shift()
    if (sc) u.uScorch.value.set(sc.x, sc.z, 0.75, 1)
    else u.uScorch.value.set(0, 0, 0, 0)
    const read = sim.targets[sim.read]
    const write = sim.targets[1 - sim.read]
    u.uPrev.value = read.texture
    const prevTarget = gl.getRenderTarget()
    gl.setRenderTarget(write)
    gl.render(sim.scene, sim.camera)
    gl.setRenderTarget(prevTarget)
    sim.read = 1 - sim.read
    env.uAccum.value = write.texture
  }, -5)

  return null
}
