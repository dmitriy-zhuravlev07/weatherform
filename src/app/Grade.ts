import { Effect } from 'postprocessing'
import { Uniform } from 'three'
import { env } from '../sim/env'

/**
 * Final colour grade (after tone mapping): a gentle S-curve, split toning — warm highlights,
 * cool teal-blue shadows (stronger blue at night) — a lift so blacks stay soft and "painted",
 * and a hair of noise to break up gradient banding in the sky.
 */
const fragment = /* glsl */ `
  uniform float uNight;
  uniform float uT;
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT) * 43758.5453); }
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = inputColor.rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Soft S-curve around mid grey.
    vec3 s = c * c * (3.0 - 2.0 * c);
    c = mix(c, s, 0.22);
    // Split toning.
    vec3 shadowTint = mix(vec3(0.93, 0.98, 1.06), vec3(0.86, 0.93, 1.12), uNight);
    vec3 highTint = mix(vec3(1.05, 1.0, 0.93), vec3(1.0, 1.0, 1.02), uNight);
    float hw = smoothstep(0.25, 0.85, l);
    c *= mix(shadowTint, highTint, hw);
    // Lifted, slightly blue blacks.
    c = c * 0.965 + vec3(0.018, 0.022, 0.03);
    // Dither.
    c += (gHash(uv * 1024.0) - 0.5) / 255.0;
    outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
  }
`

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', fragment, {
      uniforms: new Map<string, Uniform>([
        ['uNight', new Uniform(0)],
        ['uT', new Uniform(0)],
      ]),
    })
  }

  update() {
    this.uniforms.get('uNight')!.value = env.uNight.value
    this.uniforms.get('uT')!.value = (env.uTime.value * 7.13) % 100
  }
}
