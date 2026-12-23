import { useMemo, useRef } from 'react'
import { Color } from 'three'
import { formatDate, seasonName } from '../sim/season'
import { useSim } from '../sim/store'
import { useDrag } from './controls'
import { Icons } from './icons'

const SIZE = 200
const C = SIZE / 2
const R = 80
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]

/** Colour keys through the year (mid-season), blended around the ring. */
const KEYS: [number, string][] = [
  [15, '#a8d4ff'], // deep winter: icy blue
  [110, '#f6b6d2'], // blossom pink
  [150, '#9be08a'], // fresh green
  [205, '#ffd166'], // summer gold
  [290, '#ff8f52'], // autumn orange
  [335, '#c9a4ff'], // late-autumn dusk violet
]

const SEASON_ICON: Record<string, string> = { Winter: 'snow', Spring: 'blossom', Summer: 'sun', Autumn: 'leaf' }

const ang = (day: number) => (day / 365) * Math.PI * 2 - Math.PI / 2
const pt = (day: number, r = R) => [C + Math.cos(ang(day)) * r, C + Math.sin(ang(day)) * r] as const

const tmpA = new Color()
const tmpB = new Color()
function colorAt(day: number) {
  const d = ((day % 365) + 365) % 365
  for (let i = 0; i < KEYS.length; i++) {
    const [d0, c0] = KEYS[i]
    const [d1raw, c1] = KEYS[(i + 1) % KEYS.length]
    const d1 = d1raw <= d0 ? d1raw + 365 : d1raw
    const dd = d < d0 ? d + 365 : d
    if (dd >= d0 && dd <= d1) {
      const t = (dd - d0) / (d1 - d0)
      const s = t * t * (3 - 2 * t)
      return tmpA.set(c0).lerp(tmpB.set(c1), s).getStyle()
    }
  }
  return KEYS[0][1]
}

/** Season ring: drag the knob around the year; center shows season and date. */
export function SeasonPanel() {
  const day = useSim((s) => s.dayOfYear)
  const auto = useSim((s) => s.seasonAuto)
  const { setDayOfYear, setSeasonAuto } = useSim.getState()
  const svg = useRef<SVGSVGElement>(null)
  const { dragging, onPointerDown } = useDrag((e) => {
    const r = svg.current!.getBoundingClientRect()
    const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) + Math.PI / 2
    setDayOfYear((((a / (Math.PI * 2)) * 365) % 365 + 365) % 365)
  })

  // A smooth colour wheel made of short arc segments.
  const segments = useMemo(() => {
    const n = 120
    return Array.from({ length: n }, (_, i) => {
      const d0 = (i / n) * 365
      const d1 = ((i + 1.15) / n) * 365
      const [x0, y0] = pt(d0)
      const [x1, y1] = pt(d1)
      return { d: `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`, color: colorAt(d0 + 1.5), mid: d0 + 1.5 }
    })
  }, [])

  const [kx, ky] = pt(day)
  const name = seasonName(day)
  const knobColor = colorAt(day)

  return (
    <div className="season-panel glass">
      <svg
        ref={svg}
        className={`season-ring ${dragging ? 'is-drag' : ''}`}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        onPointerDown={onPointerDown}
        aria-label="Season — drag the knob around the year"
      >
        <defs>
          <radialGradient id="ringcore">
            <stop offset="0.55" stopColor={knobColor} stopOpacity="0.16" />
            <stop offset="1" stopColor={knobColor} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={R - 10} fill="url(#ringcore)" />
        <circle cx={C} cy={C} r={R} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="16" />
        {segments.map((s, i) => {
          // The part of the year around "now" glows brighter.
          let dd = Math.abs(s.mid - day)
          dd = Math.min(dd, 365 - dd)
          // Mixed with the glass instead of made transparent: overlapping see-through segments show as stripes.
          const share = Math.round(42 + 54 * Math.exp(-(dd * dd) / 1200))
          return <path key={i} d={s.d} fill="none" style={{ stroke: `color-mix(in srgb, ${s.color} ${share}%, rgb(var(--tint)))` }} strokeWidth="12" />
        })}
        {MONTH_START.map((d, i) => {
          const [x0, y0] = pt(d, R + 10)
          const [x1, y1] = pt(d, R + 14)
          const [tx, ty] = pt(d + 15, R - 17)
          return (
            <g key={i}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
              <text x={tx} y={ty + 2.8} textAnchor="middle" className="ring-month">
                {MONTHS[i]}
              </text>
            </g>
          )
        })}

        <foreignObject x={C - 50} y={C - 40} width="100" height="80">
          <div className="ring-center">
            <span className="ring-icon" style={{ color: knobColor }}>
              {Icons[SEASON_ICON[name]]}
            </span>
            <span className="ring-name">{name}</span>
            <span className="ring-meta">
              {formatDate(day)}
            </span>
          </div>
        </foreignObject>

        <circle cx={kx} cy={ky} r="15" fill={knobColor} opacity="0.28" />
        <circle cx={kx} cy={ky} r="9.5" fill="#fff" />
        <circle cx={kx} cy={ky} r="5.5" fill={knobColor} />
      </svg>
      <button className={`toggle ${auto ? 'is-on' : ''}`} onClick={() => setSeasonAuto(!auto)} aria-pressed={auto}>
        <span className="toggle-track" />
        Cycle seasons
      </button>
    </div>
  )
}
