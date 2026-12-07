import { Color } from 'three'

/** Soft stylized palette (sRGB hex; converted to linear by THREE.Color). */
const hex = {
  grass: '#8cc46c',
  grassLight: '#abd273',
  grassDark: '#6aa65a',
  alpine: '#80a463',
  sand: '#ead9a8',
  lakeShallow: '#cdbf90',
  lakeDeep: '#5d988f',
  pebble: '#aba597',
  streamBed: '#93a08e',
  rock: '#a09a91',
  rockDark: '#878178',
  rockLight: '#bfb9ae',
  peak: '#dcd7cd',
  lip: '#6a9c53',
  soil: '#9a7552',
  soilDark: '#7d5e44',
  cliff: '#9c9185',
  under: '#b3a899',
  underDark: '#958a80',
  cloud: '#ffffff',
} as const

export type PaletteKey = keyof typeof hex

export const PALETTE = Object.fromEntries(
  Object.entries(hex).map(([k, v]) => [k, new Color(v)]),
) as Record<PaletteKey, Color>
