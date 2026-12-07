import type { ReactElement } from 'react'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Minimal stroke icons (24×24). */
export const Icons: Record<string, ReactElement> = {
  orbit: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M11 11.5v-2a1.5 1.5 0 0 1 3 0V12" />
      <path d="M14 10.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M17 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.3 14a1.6 1.6 0 0 1 2.6-1.8L8 13.6" />
    </svg>
  ),
  cloud: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18Z" />
    </svg>
  ),
  rain: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M7 14h10a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 7.5 6.5 3.75 3.75 0 0 0 7 14Z" />
      <path d="M8.5 17l-1 2.5M12.5 17l-1 2.5M16.5 17l-1 2.5" />
    </svg>
  ),
  lightning: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M13.5 2.5 6 13h5l-1.5 8.5L18 10.5h-5l.5-8Z" />
    </svg>
  ),
  wind: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M3 9h11.5a2.75 2.75 0 1 0-2.6-3.6" />
      <path d="M3 13.5h15.5a2.75 2.75 0 1 1-2.6 3.6" />
      <path d="M3 18h7" opacity=".6" />
    </svg>
  ),
  fogTool: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M5 10.5a4 4 0 0 1 7.6-1.7A3.2 3.2 0 0 1 18.5 11" />
      <path d="M3.5 14.5h15M6 18h13" />
    </svg>
  ),
  clear: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M7 16h9a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 7.5 8.5 3.75 3.75 0 0 0 7 16Z" opacity=".55" />
      <path d="m4 4 16 16" />
    </svg>
  ),
  sun: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </svg>
  ),
  cloudy: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M9 9.2A4 4 0 0 1 16.4 8" opacity=".6" />
      <path d="M6.5 19h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.5 10.5 4.25 4.25 0 0 0 6.5 19Z" />
    </svg>
  ),
  storm: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M7 13h10a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 7.5 5.5 3.75 3.75 0 0 0 7 13Z" />
      <path d="m12.5 14.5-2.5 4h3l-1.5 3.5" />
    </svg>
  ),
  snow: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
      <path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2" />
    </svg>
  ),
  fog: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 9h13M7 13h13M4 17h11" />
      <path d="M8 5.5h8" opacity=".6" />
    </svg>
  ),
  heat: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="12" cy="9" r="3.5" />
      <path d="M5 17c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0M5 20.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0" />
    </svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1.2" />
      <rect x="14" y="5" width="4" height="14" rx="1.2" />
    </svg>
  ),
  help: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2-2.4 3.6M12 17h.01" />
    </svg>
  ),
  eyeOff: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c5 0 9 5 10 7a14 14 0 0 1-3.2 3.9M6.1 6.6A14.5 14.5 0 0 0 2 12c1 2 5 7 10 7a9.6 9.6 0 0 0 4.3-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  ),
  eye: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M2 12c1-2 5-7 10-7s9 5 10 7c-1 2-5 7-10 7S3 14 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  fullscreen: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
    </svg>
  ),
  broom: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M14.5 3.5 10 12" />
      <path d="M7.2 11.2 13 13.8c.9.4 1.3 1.5.8 2.4L12 20H4.5l1.4-7.3a1.6 1.6 0 0 1 1.3-1.5Z" />
      <path d="M8 20l1-3.5M11 20l.4-2" />
    </svg>
  ),
  chevron: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  moon: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  ),
  partly: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M9 2.5v1.2M3 8.5h1.2M4.8 4.3l.9.9M13.2 4.3l-.9.9" />
      <path d="M8.5 19h9a3.5 3.5 0 0 0 .4-6.97A4.6 4.6 0 0 0 9.6 12.5 3.3 3.3 0 0 0 8.5 19Z" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  leaf: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M5 19c0-8 5-13 14-14-.5 9-5.5 14-13 14" />
      <path d="M5 19c3-4 6-7 9.5-9.5" />
    </svg>
  ),
  blossom: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="12" cy="12" r="2" />
      <path d="M12 10c-2.5-1-2.5-5 0-6 2.5 1 2.5 5 0 6ZM14 12c1-2.5 5-2.5 6 0-1 2.5-5 2.5-6 0ZM12 14c2.5 1 2.5 5 0 6-2.5-1-2.5-5 0-6ZM10 12c-1 2.5-5 2.5-6 0 1-2.5 5-2.5 6 0Z" />
    </svg>
  ),
  reset: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v4.5h4.5" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  ),
  locate: (
    <svg viewBox="0 0 24 24" {...S}>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </svg>
  ),
  volume: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  ),
  volumeOff: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </svg>
  ),
}
