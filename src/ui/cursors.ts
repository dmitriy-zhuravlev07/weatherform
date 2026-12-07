/**
 * Custom cursors: thin white glyphs with a soft dark outline so they read on sky, snow and night.
 * Each tool has its own; the canvas also switches to "rotating" while orbiting and "zoom" on scroll.
 */

const SIZE = 32

/** Two passes of the same strokes: dark halo below, white line on top. */
function glyph(strokes: string, fills = '', accent?: string) {
  const line = accent ?? '#ffffff'
  return (
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="#0d1320" stroke-opacity="0.62" stroke-width="3.8">${strokes}</g>` +
    `<g stroke="${line}" stroke-width="1.7">${strokes}</g></g>` +
    (fills ? `<g stroke="#0d1320" stroke-opacity="0.62" stroke-width="1.4" fill="${line}">${fills}</g>` : '')
  )
}

function cursor(body: string, hx: number, hy: number, fallback: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${body}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hx} ${hy}, ${fallback}`
}

// A small aiming reticle at (10,10) + a tool badge in the lower-right corner.
const reticle = (accent?: string) => glyph('<circle cx="10" cy="10" r="4"/>', '<circle cx="10" cy="10" r="1.3"/>', accent)
const badge = (strokes: string) => `<g transform="translate(15 15)">${glyph(strokes)}</g>`

const ORBIT_ARCS =
  '<path d="M5 13.2A11 4.6 0 0 1 26.4 14"/><path d="M23.8 11.6l2.7 2.4-3.4 1"/>' +
  '<path d="M27 18.8A11 4.6 0 0 1 5.6 18"/><path d="M8.2 20.4l-2.7-2.4 3.4-1"/>'

export const CURSORS = {
  orbit: cursor(glyph(ORBIT_ARCS, '<circle cx="16" cy="16" r="2.4"/>'), 16, 16, 'grab'),
  rotating: cursor(glyph(ORBIT_ARCS, '<circle cx="16" cy="16" r="3"/>', '#ffd88f'), 16, 16, 'grabbing'),
  zoom: cursor(glyph('<circle cx="13" cy="13" r="7.5"/><path d="M18.5 18.5l7 7M10 13h6M13 10v6"/>'), 13, 13, 'zoom-in'),
  move: cursor(glyph('<path d="M16 4v24M4 16h24M12.5 7.5 16 4l3.5 3.5M12.5 24.5 16 28l3.5-3.5M7.5 12.5 4 16l3.5 3.5M24.5 12.5 28 16l-3.5 3.5"/>'), 16, 16, 'move'),
  cloud: cursor(reticle() + badge('<path d="M3 12h9a3 3 0 0 0 .3-6A4.3 4.3 0 0 0 3.6 6 3 3 0 0 0 3 12Z"/>'), 10, 10, 'copy'),
  rain: cursor(reticle() + badge('<path d="M7.5 1.5C5 5.2 3.5 7.4 3.5 9.4a4 4 0 0 0 8 0c0-2-1.5-4.2-4-7.9Z"/>'), 10, 10, 'cell'),
  lightning: cursor(glyph('<path d="M17.5 2 9 16h6l-3.5 13L23 13h-6.5l3-11Z"/>', '', '#fff3c4'), 11.5, 29, 'crosshair'),
  wind: cursor(reticle() + badge('<path d="M1 4.5h8a2.2 2.2 0 1 0-2.1-2.9M1 8.5h10.5a2.2 2.2 0 1 1-2.1 2.9"/>'), 10, 10, 'crosshair'),
  fog: cursor(glyph('<circle cx="16" cy="16" r="10" stroke-dasharray="3 3.2"/>', '<circle cx="16" cy="16" r="1.5"/>'), 16, 16, 'cell'),
  // Eraser: a tilted rubber block; the filled tip (bottom-left) is the hotspot.
  clear: cursor(
    glyph(
      '<path d="M5.5 21.5 17.8 9.2a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L13 26H9.9a2 2 0 0 1-1.4-.6l-3-3a.8.8 0 0 1 0-1.1Z"/>' +
        '<path d="m11.5 15.5 7 7"/><path d="M13.5 26H27"/>',
      '<path d="M5.5 21.5 11.5 15.5l7 7L14.6 26H9.9a2 2 0 0 1-1.4-.6l-3-3a.8.8 0 0 1 0-1.1Z"/>',
      undefined,
    ),
    6,
    23,
    'crosshair',
  ),
} as const

export type CursorName = keyof typeof CURSORS
