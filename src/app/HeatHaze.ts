import { Effect } from 'postprocessing'
import { Uniform } from 'three'
import { env } from '../sim/env'

const fragment = /* glsl */ `
  uniform float uHeat;
  uniform float uT;
  void mainUv(inout vec2 uv) {
    if (uHeat <= 0.001) return;
    // Shimmer strongest low in the frame, where the hot ground is.
    float mask = smoothstep(0.85, 0.25, uv.y);
    float n = sin(uv.y * 90.0 + uT * 7.0) * sin(uv.x * 55.0 - uT * 3.3)
            + 0.5 * sin(uv.y * 160.0 - uT * 11.0 + uv.x * 20.0);
    uv += vec2(n * 0.0022, n * 0.0012) * uHeat * mask;
  }
`

/** Screen-space heat shimmer, driven by env.uHeat. */
export class HeatHazeEffect extends Effect {
  constructor() {
    super('HeatHazeEffect', fragment, {
      uniforms: new Map<string, Uniform>([
        ['uHeat', new Uniform(0)],
        ['uT', new Uniform(0)],
      ]),
    })
  }

  update() {
    this.uniforms.get('uHeat')!.value = env.uHeat.value
    this.uniforms.get('uT')!.value = env.uTime.value
  }
}
