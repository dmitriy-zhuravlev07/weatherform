import { useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { clamp } from '../utils/math'

/** Pointer-drag helper: calls onDrag with the event on down and every move until release. */
export function useDrag(onDrag: (e: { clientX: number; clientY: number }, el: Element) => void) {
  const [dragging, setDragging] = useState(false)
  const onPointerDown = (e: RPointerEvent<Element>) => {
    if (e.button !== 0) return
    // No text selection / native drag while scrubbing.
    e.preventDefault()
    window.getSelection()?.removeAllRanges()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    setDragging(true)
    onDrag(e, el)
    const move = (ev: PointerEvent) => onDrag(ev, el)
    const up = () => {
      setDragging(false)
      el.removeEventListener('pointermove', move as EventListener)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move as EventListener)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }
  return { dragging, onPointerDown }
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format?: (v: number) => string
  onChange: (v: number) => void
  /** CSS background for the filled part. */
  fill?: string
}

export function Slider({ label, value, min, max, step = 0.01, format, onChange, fill }: SliderProps) {
  const track = useRef<HTMLDivElement>(null)
  const set = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    const t = clamp((clientX - r.left) / r.width, 0, 1)
    const v = min + t * (max - min)
    onChange(Math.round(v / step) * step)
  }
  const { dragging, onPointerDown } = useDrag((e) => set(e.clientX))
  const t = clamp((value - min) / (max - min), 0, 1)
  return (
    <div className={`slider ${dragging ? 'is-drag' : ''}`}>
      <div className="slider-top">
        <span className="slider-label">{label}</span>
        <span className="slider-value">{format ? format(value) : value.toFixed(2)}</span>
      </div>
      <div
        ref={track}
        className="slider-track"
        onPointerDown={onPointerDown}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(clamp(value + (max - min) / 20, min, max))
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(clamp(value - (max - min) / 20, min, max))
        }}
      >
        <div className="slider-fill" style={{ width: `${t * 100}%`, ['--fill' as string]: fill }} />
        <div className="slider-thumb" style={{ left: `${t * 100}%` }} />
      </div>
    </div>
  )
}

/** Compass dial for wind direction (degrees, 0 = east, clockwise on screen = toward +Z/south). */
export function Dial({ value, onChange, label, gust = 0 }: { value: number; onChange: (deg: number) => void; label: string; /** 0..1, how much the needle shivers on hover. */ gust?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  const { onPointerDown } = useDrag((e) => {
    const r = ref.current!.getBoundingClientRect()
    const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
    onChange(((a * 180) / Math.PI + 360) % 360)
  })
  const a = (value * Math.PI) / 180
  const x = 22 + Math.cos(a) * 14
  const y = 22 + Math.sin(a) * 14
  return (
    <svg ref={ref} className="dial" viewBox="0 0 44 44" onPointerDown={onPointerDown} role="slider" aria-label={label} aria-valuenow={Math.round(value)}>
      <circle cx="22" cy="22" r="20" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.2)" />
      {[0, 90, 180].map((d) => (
        <circle key={d} cx={22 + Math.cos((d * Math.PI) / 180) * 17} cy={22 + Math.sin((d * Math.PI) / 180) * 17} r="1.2" fill="rgba(255,255,255,0.45)" />
      ))}
      <text x="22" y="11" textAnchor="middle" fontSize="8" fontWeight="500" fill="rgba(255,255,255,0.75)">
        N
      </text>
      <g className="dial-needle" style={{ transformOrigin: '22px 22px', ['--shiver' as string]: `${2 + gust * 14}deg` }}>
      <line x1={22 - (x - 22) * 0.6} y1={22 - (y - 22) * 0.6} x2={x} y2={y} stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d={`M ${x} ${y} L ${x - Math.cos(a - 0.5) * 6} ${y - Math.sin(a - 0.5) * 6} M ${x} ${y} L ${x - Math.cos(a + 0.5) * 6} ${y - Math.sin(a + 0.5) * 6}`}
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      </g>
    </svg>
  )
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} role="radio" aria-checked={value === o.id} className={value === o.id ? 'is-on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
