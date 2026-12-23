import type { ReactElement } from 'react'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const LINE = { ...S, strokeWidth: 2.3 } as const

/* Weather icons are filled and slightly uneven; colours come from the --i-* variables in ui.css.
   The i-* classes are hooks for the small hover animations there. */
function CloudShape({ fill }: { fill: string }) {
  return <path d="M6.8 18.3c-2.5 0-4.4-1.7-4.4-4 0-2 1.4-3.6 3.4-3.9C6.3 7.3 8.8 5.2 11.7 5.2c2.6 0 4.7 1.5 5.7 3.8 2.5.1 4.4 2.1 4.4 4.5 0 2.7-2.1 4.8-4.8 4.8Z" fill={fill} />
}

function Cloud({ up = false, fill = 'var(--i-cloud)' }: { up?: boolean; fill?: string }) {
  return (
    <g className="i-part i-cloud">
      <g transform={up ? 'translate(1.2 -2.6) scale(0.9)' : undefined}>
        <CloudShape fill={fill} />
      </g>
    </g>
  )
}

function Drops() {
  return (
    <g className="i-part i-drops">
      <path {...LINE} stroke="var(--i-rain)" d="m8 17-.9 2.3M12.5 17.5l-1.3 3.7M16.7 16.9l-.8 2.1" />
    </g>
  )
}

function Sun({ fill = 'var(--i-sun)' }: { fill?: string }) {
  return (
    <>
      <circle cx="12" cy="12" r="4.7" fill={fill} />
      <g className="i-part i-rays">
        <path {...S} strokeWidth={2.1} stroke={fill} d="M12.1 2.3v2.1M12 19.5v2.2M2.3 11.9h2.2M19.5 12.1h2.2M5.2 5l1.5 1.6M17.3 17.4l1.5 1.4M5.1 18.9l1.6-1.5M17.4 6.7l1.4-1.6" />
      </g>
    </>
  )
}

function Gust() {
  return (
    <g className="i-part i-gust" {...LINE} stroke="var(--i-wind)">
      <path d="M2.8 9.2c4 .3 7.8-.1 11.6 0a2.9 2.9 0 1 0-2.8-3.7" />
      <path d="M4.6 13.7c4.8-.2 9.3.1 13.9 0a2.9 2.9 0 1 1-2.7 3.8" />
      <path d="M2.9 18.2c2.5-.2 4.7 0 6.9-.1" />
    </g>
  )
}

/** 24×24 icons: filled ones for weather, quiet strokes for the interface. */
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
    <svg viewBox="0 0 24 24">
      <Cloud />
    </svg>
  ),
  rain: (
    <svg viewBox="0 0 24 24">
      <Cloud up />
      <Drops />
    </svg>
  ),
  lightning: (
    <svg viewBox="0 0 24 24">
      <path className="i-part i-bolt" d="M14.2 2.2c.5-.6 1.3-.1 1.1.6l-1.7 6.4 4.3.4c.7.1 1 .8.5 1.4L9.9 21.6c-.5.6-1.4.2-1.2-.6l1.6-6.9-4.1-.5c-.7-.1-1-.9-.5-1.4Z" fill="var(--i-bolt)" />
    </svg>
  ),
  wind: (
    <svg viewBox="0 0 24 24">
      <Gust />
    </svg>
  ),
  fogTool: (
    <svg viewBox="0 0 24 24">
      <g transform="translate(0 -2.6)">
        <Cloud />
      </g>
      <path {...LINE} stroke="var(--i-cloud-back)" d="M4.2 18.4h13.4M8 21.6h11.6" />
    </svg>
  ),
  clear: (
    <svg viewBox="0 0 24 24">
      <g opacity="0.75">
        <Cloud />
      </g>
      <path {...S} strokeWidth={2.2} d="M4.6 4.2 19.8 20.4" />
    </svg>
  ),
  sun: (
    <svg viewBox="0 0 24 24">
      <Sun />
    </svg>
  ),
  cloudy: (
    <svg viewBox="0 0 24 24">
      <g transform="translate(8.6 0.6) scale(0.62)">
        <CloudShape fill="var(--i-cloud-back)" />
      </g>
      <g transform="translate(-0.6 3.4) scale(0.92)">
        <Cloud />
      </g>
    </svg>
  ),
  storm: (
    <svg viewBox="0 0 24 24">
      <Cloud up fill="var(--i-storm)" />
      <path className="i-part i-bolt" d="M12.6 12.2 8.7 17c-.3.4-.1.8.4.8l2.2.1-.9 3.8c-.1.6.5.8.9.4l4.4-5.3c.3-.4.1-.8-.4-.9l-2.3-.2 1.1-3.1c.2-.7-.9-1.1-1.5-.4Z" fill="var(--i-bolt)" />
    </svg>
  ),
  snow: (
    <svg viewBox="0 0 24 24">
      <g className="i-part i-flakes" {...S} stroke="var(--i-snow)" strokeWidth={1.9}>
        <path d="M12.1 2.8v18.3M4.3 7.3l15.6 9.2M4.1 16.7l15.7-9.4" />
        <path d="m9.6 4.6 2.5 2.2 2.4-2.3M9.7 19.6l2.4-2.3 2.5 2.1M4.2 10.6l3.2-.9-.7-3.3M20 13.4l-3.3.8.7 3.4" strokeWidth={1.5} />
      </g>
    </svg>
  ),
  fog: (
    <svg viewBox="0 0 24 24">
      <g className="i-part i-gust" {...LINE} stroke="var(--i-fog)">
        <path d="M8.2 5.6h8.4M3.8 10h13.4M6.9 14.4h13.2M4.6 18.8h9.8" />
      </g>
    </svg>
  ),
  heat: (
    <svg viewBox="0 0 24 24">
      <g transform="translate(0 -2.8)">
        <Sun fill="var(--i-heat)" />
      </g>
      <path {...LINE} stroke="var(--i-sun)" d="M4.4 21c1.4-1.3 2.6-1.3 3.9-.1s2.5 1.2 3.8 0 2.5-1.2 3.8 0 2.4 1.1 3.7-.1" />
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
  chevron: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  moon: (
    <svg viewBox="0 0 24 24">
      <path d="M19.9 15.1c.5-.2 1 .3.8.8A9.3 9.3 0 1 1 9.3 3.4c.6-.2 1 .4.7.9a7.6 7.6 0 0 0 9.9 10.8Z" fill="var(--i-moon)" />
    </svg>
  ),
  partly: (
    <svg viewBox="0 0 24 24">
      <g transform="translate(-2.4 -3) scale(0.9)">
        <Sun />
      </g>
      <g transform="translate(3.4 5.4) scale(0.8)">
        <Cloud />
      </g>
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" {...S}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  leaf: (
    <svg viewBox="0 0 24 24">
      <path d="M5.6 18.2C3.4 10.4 9.2 4 19.4 4.2c.5 0 .8.4.8.9-.2 9.6-6.3 15.4-13 13.6Z" fill="currentColor" />
      <path {...S} strokeWidth={1.5} stroke="rgb(var(--tint))" d="M8.4 16c2-2.9 4.2-4.9 7-6.7" />
      <path {...S} d="M4 20.6c.5-1 1.1-1.9 1.8-2.7" />
    </svg>
  ),
  blossom: (
    <svg viewBox="0 0 24 24">
      <g fill="currentColor">
        <ellipse cx="12" cy="6.6" rx="3.1" ry="3.9" />
        <ellipse cx="12" cy="6.5" rx="3.2" ry="3.8" transform="rotate(72 12 12)" />
        <ellipse cx="12" cy="6.6" rx="3" ry="4" transform="rotate(144 12 12)" />
        <ellipse cx="12" cy="6.4" rx="3.2" ry="3.9" transform="rotate(216 12 12)" />
        <ellipse cx="12" cy="6.6" rx="3.1" ry="3.8" transform="rotate(288 12 12)" />
      </g>
      <circle cx="12" cy="12" r="2.3" fill="var(--i-sun)" />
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
