import { useEffect } from 'react'
import { Color, type HSL, SRGBColorSpace } from 'three'
import { env } from '../sim/env'
import { clamp } from '../utils/math'

const mixed = new Color()
const out = new Color()
const hsl: HSL = { h: 0, s: 0, l: 0 }

const rgb = (h: number, s: number, l: number) => {
  const c = out.setHSL(h, s, l, SRGBColorSpace).getHex(SRGBColorSpace)
  return `${c >> 16} ${(c >> 8) & 255} ${c & 255}`
}

/**
 * Lets the glass pick up the light of the scene: blue by day, plum at sunset, deep at night, milky in fog.
 * Only hue comes straight from the sky; lightness stays in a dark range so white text always reads.
 */
export function useGlassTint() {
  useEffect(() => {
    const root = document.documentElement
    let last = ''
    const update = () => {
      // A lightning flash would make every panel blink.
      if (env.uFlash.value > 0.02) return
      const night = clamp(env.uNight.value, 0, 1)
      const fog = clamp(env.uFog.value, 0, 1)
      mixed.copy(env.uSkyTop.value).lerp(env.uSkyHorizon.value, 0.4).getHSL(hsl, SRGBColorSpace)
      const s = clamp(hsl.s * 0.7, 0.12, 0.36) * (1 - fog * 0.5)
      const tint = rgb(hsl.h, s, 0.165 - night * 0.055 + fog * (1 - night) * 0.035)
      const glow = rgb(hsl.h, clamp(hsl.s, 0.2, 0.7), 0.88)
      if (tint + glow === last) return
      last = tint + glow
      root.style.setProperty('--tint', tint)
      root.style.setProperty('--glow', glow)
    }
    update()
    const id = setInterval(update, 200)
    return () => clearInterval(id)
  }, [])
}
