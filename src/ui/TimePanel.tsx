import { useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { useLive } from '../sim/live'
import { formatDate } from '../sim/season'
import { useSim } from '../sim/store'
import { sunDirection } from '../sim/sun'
import { clamp } from '../utils/math'
import { Segmented, useDrag } from './controls'
import { Icons } from './icons'

const W = 254
const H = 74
/** Horizon line. Day arc rises above it, night dips below with a gentler scale so it never hits the labels. */
const MID = 42
const AMP_DAY = 32
const AMP_NIGHT = 15
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const fmt = (h: number) => {
  const hh = Math.floor(h)
  const mm = Math.floor((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}
const yOf = (e: number) => MID - (e > 0 ? e * AMP_DAY : e * AMP_NIGHT)

/** Clock, scrubbable sun path for the current date, play/pause and speed. */
export function TimePanel() {
  const hours = useSim((s) => s.hours)
  const day = useSim((s) => s.dayOfYear)
  const paused = useSim((s) => s.paused)
  const timeScale = useSim((s) => s.timeScale)
  const { setHours, setPaused, setTimeScale } = useSim.getState()
  const livePlace = useLive((s) => (s.status === 'on' ? s.place : null))

  // Real sun elevation through this day → curve (long summer days, short winter ones).
  const dayKey = Math.round(day)
  const curve = useMemo(() => {
    const v = new Vector3()
    const pts: [number, number][] = []
    for (let i = 0; i <= 96; i++) {
      const h = (i / 96) * 24
      pts.push([(h / 24) * W, yOf(sunDirection(h, dayKey, v).y)])
    }
    return pts
    // The sun path also depends on where the valley is (live city latitude).
  }, [dayKey, livePlace])

  const svg = useRef<SVGSVGElement>(null)
  const toHours = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect()
    return clamp((clientX - r.left) / r.width, 0, 0.9999) * 24
  }
  const { dragging, onPointerDown } = useDrag((e) => setHours(toHours(e.clientX)))
  const [hover, setHover] = useState<number | null>(null)

  const sunY = yOf(sunDirection(hours, day, new Vector3()).y)
  const sunX = (hours / 24) * W
  const isDay = sunY < MID
  const path = curve.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const dayPath = curve.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${Math.min(y, MID).toFixed(1)}`).join(' ') + ` L${W},${MID} L0,${MID} Z`
  const ghost = hover !== null && !dragging ? hover : null
  const ghostX = ghost !== null ? (ghost / 24) * W : 0

  return (
    <div className="time-panel glass">
      <div className="time-head">
        <button className="play-btn" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'} data-tip={paused ? 'Play  Space' : 'Pause  Space'}>
          {paused ? Icons.play : Icons.pause}
        </button>
        <div className="clock">{fmt(hours)}</div>
        <div className="date">
          {DAYS[Math.floor(day) % 7]}
          <br />
          {formatDate(day)}
        </div>
      </div>

      <svg
        ref={svg}
        className={`sun-track ${dragging ? 'is-drag' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => setHover(toHours(e.clientX))}
        onPointerLeave={() => setHover(null)}
        aria-label="Drag the sun to scrub the time of day"
      >
        <defs>
          <linearGradient id="dayfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#ffd98a" stopOpacity="0.38" />
            <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="sunglow">
            <stop offset="0" stopColor="#ffd27a" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y={MID} width={W} height={AMP_NIGHT + 2} fill="rgba(10,16,32,0.16)" rx="3" />
        <path d={dayPath} fill="url(#dayfill)" />
        <line x1="0" x2={W} y1={MID} y2={MID} stroke="rgba(255,255,255,0.3)" strokeDasharray="2 4" />
        <path d={path} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" />
        {[0, 6, 12, 18, 24].map((h) => (
          <line key={h} x1={(h / 24) * W} x2={(h / 24) * W} y1={H - 14} y2={H - 11} stroke="rgba(255,255,255,0.3)" />
        ))}
        {[6, 12, 18].map((h) => (
          <text key={h} x={(h / 24) * W} y={H - 1} textAnchor="middle" className="track-label">
            {h}:00
          </text>
        ))}

        {ghost !== null && (
          <g className="track-ghost">
            <line x1={ghostX} x2={ghostX} y1="4" y2={H - 14} stroke="rgba(255,255,255,0.4)" strokeDasharray="2 3" />
            <text x={clamp(ghostX, 16, W - 16)} y="9" textAnchor="middle">
              {fmt(ghost)}
            </text>
          </g>
        )}

        <g className="sun-knob">
          {isDay ? <circle cx={sunX} cy={sunY} r="16" fill="url(#sunglow)" /> : <circle cx={sunX} cy={sunY} r="10" fill="rgba(180,200,255,0.18)" />}
          {/* Drag affordance: little arrows either side of the knob. */}
          <path
            className="knob-arrows"
            d={`M ${sunX - 13} ${sunY - 3.5} l -3.5 3.5 l 3.5 3.5 M ${sunX + 13} ${sunY - 3.5} l 3.5 3.5 l -3.5 3.5`}
            fill="none"
            stroke="#fff"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={sunX} cy={sunY} r={isDay ? 6.5 : 5} fill={isDay ? '#ffd27a' : '#dfe6ff'} stroke="#fff" strokeWidth="1.8" />
        </g>
      </svg>

      <div className="speed">
        <Segmented
          label="Time speed"
          value={paused ? 0 : timeScale}
          onChange={(v) => {
            setPaused(false)
            setTimeScale(v)
          }}
          options={[
            { id: 1, label: '1×' },
            { id: 5, label: '5×' },
            { id: 20, label: '20×' },
            { id: 60, label: '60×' },
          ]}
        />
        <span className={`speed-note ${livePlace ? 'is-live' : ''}`}>
          {livePlace ? 'Real time' : paused ? 'Paused' : `1 day ≈ ${fmtDur(12 / timeScale)}`}
        </span>
      </div>
    </div>
  )
}

function fmtDur(min: number) {
  return min >= 1 ? `${Math.round(min)} min` : `${Math.round(min * 60)} s`
}
