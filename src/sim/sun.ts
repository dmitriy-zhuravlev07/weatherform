import { Vector3 } from 'three'

const DEG = Math.PI / 180
/** Default latitude of the imaginary valley. Mid-latitude → real seasons, long summer days. */
export const LATITUDE = 48 * DEG

/**
 * Where the valley "is". Live mode moves it to the chosen city: its latitude (as a northern
 * mirror — the season is already flipped for the south) and the gap between clock time and
 * solar time (timezone vs longitude, daylight saving).
 */
export const site = { lat: LATITUDE, solarShift: 0 }

export function setSite(latDeg: number | null, solarShiftHours = 0) {
  site.lat = latDeg === null ? LATITUDE : Math.min(66, Math.abs(latDeg)) * DEG
  site.solarShift = solarShiftHours
}

/** Solar declination for a day of year (radians). */
export function declination(dayOfYear: number) {
  return 23.44 * DEG * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365)
}

/**
 * Direction to a celestial body in world space (+X east, +Y up, −Z north)
 * from hour angle and declination.
 */
function direction(hourAngle: number, decl: number, out: Vector3) {
  const sinL = Math.sin(site.lat)
  const cosL = Math.cos(site.lat)
  const e = -Math.cos(decl) * Math.sin(hourAngle)
  const n = cosL * Math.sin(decl) - sinL * Math.cos(decl) * Math.cos(hourAngle)
  const u = sinL * Math.sin(decl) + cosL * Math.cos(decl) * Math.cos(hourAngle)
  return out.set(e, u, -n).normalize()
}

export function sunDirection(hours: number, dayOfYear: number, out = new Vector3()) {
  return direction((hours + site.solarShift - 12) * 15 * DEG, declination(dayOfYear), out)
}

/** Simplified moon: roughly opposite the sun (always full), mirrored declination. */
export function moonDirection(hours: number, dayOfYear: number, out = new Vector3()) {
  return direction((hours + site.solarShift - 12) * 15 * DEG + Math.PI + 0.35, -declination(dayOfYear) * 0.8, out)
}
