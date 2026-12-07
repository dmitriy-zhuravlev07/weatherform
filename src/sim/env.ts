import { Color, type Texture, Vector3, Vector4 } from 'three'

/** Max simultaneous clouds (uniform array size shared by every weather shader). */
export const MAX_CLOUDS = 12

/**
 * Shared shader uniforms. Every custom material references these objects directly,
 * so the simulation updates them once per frame without React re-renders.
 */
export const env = {
  /** Real seconds since start (animation time, unaffected by time scale). */
  uTime: { value: 0 },
  /** Simulation hours 0..24. */
  uHours: { value: 14 },

  uSunDir: { value: new Vector3(0.5, 0.8, 0.3).normalize() },
  uMoonDir: { value: new Vector3(-0.5, -0.8, -0.3).normalize() },
  /** Direct light color × intensity (sun or moon, whichever is up). */
  uLightColor: { value: new Color(1, 1, 1) },
  uLightDir: { value: new Vector3(0.5, 0.8, 0.3).normalize() },
  /** Ambient sky light color × intensity. */
  uAmbient: { value: new Color(0.6, 0.65, 0.7) },

  uSkyTop: { value: new Color('#7fb6e6') },
  uSkyHorizon: { value: new Color('#f4e7d6') },
  uSkyBottom: { value: new Color('#b9cde2') },

  /** 0 = full day, 1 = full night. */
  uNight: { value: 0 },
  /** 0..1 share of village windows that are lit. */
  uVillageLight: { value: 0 },

  uWindDir: { value: new Vector3(1, 0, 0.3).normalize() },
  /** 0 = calm, 1 = storm. */
  uWindStrength: { value: 0.25 },

  // ── Weather ──
  /** Per cloud slot: x, z, footprint radius, precipitation 0..1. */
  uClouds: { value: Array.from({ length: MAX_CLOUDS }, () => new Vector4()) },
  /** Per cloud slot: base altitude, darkness, 0, 0. */
  uCloudsB: { value: Array.from({ length: MAX_CLOUDS }, () => new Vector4()) },
  uCloudCount: { value: 0 },
  /** 0 = all precipitation is rain, 1 = all snow. */
  uSnow: { value: 0 },
  /** Lightning flash 0..1 (decays fast). */
  uFlash: { value: 0 },
  uFog: { value: 0 },
  uHeat: { value: 0 },
  uOvercast: { value: 0 },
  uFogColor: { value: new Color('#efe3d5') },
  uFogNear: { value: 70 },
  uFogFar: { value: 280 },
  /** Wetness (r) and snow cover (g) painted top-down over the island. */
  uAccum: { value: null as Texture | null },
  /** minX, minZ, sizeX, sizeZ of the accumulation map in world units. */
  uAccumBounds: { value: new Vector4(-12, -12, 24, 24) },
  /** Top-down terrain height (r) over the same bounds; −30 outside the island. */
  uHeightMap: { value: null as Texture | null },
  /** Lake ice 0..1 */
  uIce: { value: 0 },
  /** Local wind from the wind brush: RG = xz velocity over uAccumBounds. */
  uFlowField: { value: null as Texture | null },

  // ── Seasons ──
  /** Weights: spring, summer, autumn, winter. */
  uSeasonW: { value: new Vector4(0, 1, 0, 0) },
  uLeafLoss: { value: 0 },
  uAutumn: { value: 0 },
  uBlossom: { value: 0 },
  uFlowers: { value: 1 },
  /** Altitude above which snow lies (mountain snow cap). */
  uSnowline: { value: 6 },
  /** 0..1 winter blanket of snow independent of clouds. */
  uSeasonSnow: { value: 0 },
}

export type Env = typeof env
