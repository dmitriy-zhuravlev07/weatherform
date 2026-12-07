import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { smoothstep } from '../utils/math'
import { Color } from 'three'
import { type Atmosphere, evaluateAtmosphere } from './atmosphere'
import { weather } from './weather'
import { baseTemperature, evaluateSeason, season } from './season'
import { clock } from './clock'
import { env } from './env'
import { useSim } from './store'
import { moonDirection, sunDirection } from './sun'

/** Share of windows lit: everyone's home in the evening, most go to bed after midnight. */
function villageLight(hours: number, night: number) {
  const hh = hours < 12 ? hours + 24 : hours // 12..36, midnight = 24
  const asleep = smoothstep(22.5, 25.5, hh) * (1 - smoothstep(28.6, 29.6, hh))
  return night * (1 - 0.75 * asleep)
}

const GREY = new Color()
const FOG_TINT = new Color('#c9d0d6')
const HEAT_TINT = new Color('#fff0d0')
const FLASH = new Color('#e6ecff')

/** Overcast greys and dims the sky and light; fog washes out the horizon; heat warms and brightens; lightning flashes. */
function applyWeatherToAtmosphere(a: Atmosphere) {
  const o = env.uOvercast.value
  const fog = env.uFog.value
  const heat = env.uHeat.value
  const flash = env.uFlash.value
  const grey = (c: Color, amount: number, tint = 1) => {
    const l = (c.r * 0.3 + c.g * 0.55 + c.b * 0.15) * tint
    GREY.setRGB(l * 0.95, l * 0.98, l * 1.04)
    c.lerp(GREY, amount)
  }
  grey(a.top, o * 0.8, 0.85)
  grey(a.horizon, o * 0.7, 0.9)
  grey(a.bottom, o * 0.6, 0.9)
  grey(a.ambient, o * 0.5)
  // Thunderheads make the whole scene darker, not just greyer.
  const gloom = weather.gloom
  a.top.multiplyScalar(1 - 0.55 * gloom)
  a.horizon.multiplyScalar(1 - 0.45 * gloom)
  a.bottom.multiplyScalar(1 - 0.45 * gloom)
  a.ambientIntensity *= 1 - 0.35 * gloom
  a.sunIntensity *= 1 - 0.6 * o
  a.moonIntensity *= 1 - 0.7 * o
  a.ambientIntensity *= 1 - 0.2 * o

  // Fog: horizon and lower sky dissolve into a pale, light-dependent haze.
  FOG_TINT.copy(a.horizon).lerp(GREY.setScalar(a.ambientIntensity * 0.55), 0.35)
  a.horizon.lerp(FOG_TINT, fog * 0.6)
  a.bottom.lerp(a.horizon, fog * 0.8)
  a.sunIntensity *= 1 - 0.35 * fog

  a.sunIntensity *= 1 + 0.25 * heat
  a.sunColor.lerp(HEAT_TINT, heat * 0.4)
  a.horizon.lerp(HEAT_TINT, heat * 0.2)

  if (flash > 0) {
    a.top.lerp(FLASH, flash * 0.6)
    a.horizon.lerp(FLASH, flash * 0.5)
    a.ambient.lerp(FLASH, flash * 0.7)
    a.ambientIntensity += flash * 1.6
  }

  env.uFogColor.value.copy(a.horizon)
  env.uFogNear.value = 70 - 62 * fog
  env.uFogFar.value = 280 - 238 * Math.sqrt(fog)
}

/** Advances the clock and pushes sun, sky and light state into the shared uniforms. */
export function SimDriver() {
  const syncTimer = useRef(0)

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    env.uTime.value += dt
    clock.advance(dt)

    const sun = sunDirection(clock.hours, clock.dayOfYear, env.uSunDir.value)
    const moon = moonDirection(clock.hours, clock.dayOfYear, env.uMoonDir.value)
    const a = evaluateAtmosphere(sun.y, moon.y)
    if (clock.seasonAuto && !clock.paused) clock.dayOfYear = (clock.dayOfYear + dt * clock.daysPerSecond) % 365
    evaluateSeason(clock.dayOfYear)
    weather.update(dt, sun.y, baseTemperature(clock.dayOfYear, clock.hours))
    // Snow line: low in cold weather, above the peak in summer heat.
    env.uSnowline.value = 3.0 + Math.max(0, weather.temperature) * 0.12
    // Winter blanket: builds slowly while it's cold in winter, melts fast otherwise.
    const wantSnow = season.winter * (1 - smoothstep(-3, 1.5, weather.temperature))
    const ss = env.uSeasonSnow.value
    env.uSeasonSnow.value = weather.clearing > 0 ? Math.max(0, ss - dt) : ss + (wantSnow - ss) * (1 - Math.exp(-dt * (wantSnow > ss ? 0.08 : 0.3)))
    applyWeatherToAtmosphere(a)

    env.uHours.value = clock.hours
    env.uSkyTop.value.copy(a.top)
    env.uSkyHorizon.value.copy(a.horizon)
    env.uSkyBottom.value.copy(a.bottom)
    env.uNight.value = a.night
    env.uVillageLight.value = villageLight(clock.hours, a.night)
    env.uAmbient.value.copy(a.ambient).multiplyScalar(a.ambientIntensity)

    // One shadow-casting key light: the sun by day, the moon by night.
    if (a.sunIntensity >= a.moonIntensity) {
      env.uLightDir.value.copy(sun)
      env.uLightColor.value.copy(a.sunColor).multiplyScalar(a.sunIntensity)
    } else {
      env.uLightDir.value.copy(moon)
      env.uLightColor.value.copy(a.sunColor).multiplyScalar(a.moonIntensity)
    }

    syncTimer.current += rawDt
    if (syncTimer.current > 0.2) {
      syncTimer.current = 0
      useSim.setState({ hours: clock.hours, dayOfYear: clock.dayOfYear })
    }
  }, -10) // before everything else

  return null
}
