/**
 * Island layout. +X = east, +Z = south, Y = up. Units are roughly "meters at diorama scale".
 */
export const ISLAND = {
  seed: 7,
  radiusX: 9.5,
  radiusZ: 8.0,
  waterLevel: 0.35,
  baseHeight: 0.9,

  peaks: [
    { x: -0.9, z: -4.3, height: 4.3, radius: 4.2 },
    { x: 2.9, z: -4.8, height: 2.7, radius: 2.8 },
    { x: -4.6, z: -4.0, height: 1.9, radius: 2.3 },
  ],

  lake: { x: 1.7, z: 1.9, radius: 2.7, depth: 0.85 },

  village: { x: -3.1, z: 2.1, radius: 2.4, height: 0.74 },

  /** Stream from the mountain spring down into the lake. */
  stream: [
    [-0.6, -2.7],
    [-0.15, -2.1],
    [-0.05, -1.5],
    [0.45, -1.05],
    [0.6, -0.55],
    [1.15, -0.1],
  ] as ReadonlyArray<readonly [number, number]>,

  /** Lake outflow direction (radians, atan2(z, x)) — runs to the rim and becomes the waterfall. */
  outletAngle: 0.62,
} as const
