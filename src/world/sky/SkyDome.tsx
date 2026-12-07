import { useMemo } from 'react'
import { BackSide, ShaderMaterial } from 'three'
import { env } from '../../sim/env'
import { glslNoise } from '../../shaders/noise'

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }
`

const fragment = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyBottom;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uNight;
  uniform float uHours;
  uniform float uTime;
  uniform float uOvercast;
  uniform float uFog;
  uniform vec3 uFogColor;
  varying vec3 vDir;

  ${glslNoise}

  vec3 rotateY(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
  }
  vec3 rotateX(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  }

  float stars(vec3 dir) {
    // Sky turns with the hours around a tilted pole.
    vec3 d = rotateX(dir, 0.73);
    d = rotateY(d, uHours / 24.0 * 6.2831853);
    vec3 p = d * 140.0;
    vec3 cell = floor(p);
    float h = hash13(cell);
    if (h < 0.985) return 0.0;
    vec3 c = cell + 0.5 + (vec3(hash13(cell + 1.7), hash13(cell + 3.1), hash13(cell + 5.3)) - 0.5) * 0.6;
    float dist = length(p - c);
    float size = mix(0.08, 0.2, hash13(cell + 9.0));
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 40.0);
    return smoothstep(size, 0.0, dist) * twinkle * mix(0.5, 1.6, fract(h * 37.0));
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    vec3 c = y > 0.0
      ? mix(uSkyHorizon, uSkyTop, pow(smoothstep(0.0, 1.0, y), 0.45))
      : mix(uSkyHorizon, uSkyBottom, pow(smoothstep(0.0, 1.0, -y), 0.4));

    // Sun: soft halo + disc. Warmer and wider near the horizon.
    float sd = max(dot(dir, uSunDir), 0.0);
    float low = 1.0 - smoothstep(0.0, 0.35, uSunDir.y);
    vec3 sunTint = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.6, 0.35), low);
    float sunVis = smoothstep(-0.08, 0.02, uSunDir.y) * (1.0 - 0.85 * uOvercast) * (1.0 - 0.6 * uFog);
    c += sunTint * pow(sd, 6.0) * 0.18 * (0.4 + low) * sunVis;
    c += sunTint * pow(sd, 120.0) * 0.6 * sunVis;
    c += sunTint * smoothstep(0.9993, 0.9996, sd) * 6.0 * sunVis;

    // Moon disc with a faint glow.
    float md = max(dot(dir, uMoonDir), 0.0);
    float moonVis = smoothstep(-0.05, 0.05, uMoonDir.y) * uNight * (1.0 - 0.8 * uOvercast);
    c += vec3(0.75, 0.82, 1.0) * pow(md, 60.0) * 0.12 * moonVis;
    c += vec3(0.95, 0.96, 1.0) * smoothstep(0.99955, 0.9998, md) * 2.2 * moonVis;

    // Stars above the horizon, fading in at night.
    float starMask = uNight * smoothstep(-0.02, 0.25, y) * (1.0 - smoothstep(0.9, 1.0, md)) * (1.0 - uOvercast);
    c += vec3(0.9, 0.93, 1.0) * stars(dir) * starMask;

    // Fog swallows the lower sky.
    c = mix(c, uFogColor, uFog * 0.85 * (1.0 - smoothstep(-0.2, 0.55, y)));

    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Gradient sky with sun, moon and stars, driven entirely by shared env uniforms. */
export function SkyDome() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uSkyTop: env.uSkyTop,
          uSkyHorizon: env.uSkyHorizon,
          uSkyBottom: env.uSkyBottom,
          uSunDir: env.uSunDir,
          uMoonDir: env.uMoonDir,
          uNight: env.uNight,
          uHours: env.uHours,
          uTime: env.uTime,
          uOvercast: env.uOvercast,
          uFog: env.uFog,
          uFogColor: env.uFogColor,
        },
      }),
    [],
  )

  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[500, 48, 24]} />
    </mesh>
  )
}
