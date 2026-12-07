import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { create } from 'zustand'
import { useLive } from '../sim/live'
import { useSim } from '../sim/store'
import { Icons } from './icons'
import { LiveCard } from './LivePanel'
import { SeasonPanel } from './SeasonPanel'
import { TimePanel } from './TimePanel'
import type { Readout } from './useReadout'
import { WeatherPanel } from './WeatherPanel'
import { useEdgeFade } from './useEdgeFade'

type Sheet = 'weather' | 'time' | 'live'

interface SheetState {
  open: Sheet | null
  closing: boolean
  toggle: (id: Sheet) => void
  close: () => void
  finishClose: (id: Sheet) => void
}

/** The top status chip, tabs and grab handle share the same dismissal state. */
const useSheet = create<SheetState>()((set) => ({
  open: null,
  closing: false,
  toggle: (id) => set((s) => (s.open === id && !s.closing ? { closing: true } : { open: id, closing: false })),
  close: () => set((s) => (s.open && !s.closing ? { closing: true } : s)),
  finishClose: (id) => set((s) => (s.open === id && s.closing ? { open: null, closing: false } : s)),
}))

/** Compact "weather · time" chip for the phone top bar; tap opens the weather sheet. */
export function MobileStatus({ readout }: { readout: Readout }) {
  const hours = useSim((s) => s.hours)
  const toggle = useSheet((s) => s.toggle)
  const expanded = useSheet((s) => s.open === 'weather' && !s.closing)
  return (
    <button className="m-status glass" onClick={() => toggle('weather')} aria-label="Weather and time" aria-expanded={expanded}>
      <span className="m-status-icon">{Icons[readout.icon]}</span>
      <span className="m-status-temp">{Math.round(readout.temperature)}°</span>
      <span className="m-status-sep" />
      <span className="m-status-time">{fmt(hours)}</span>
    </button>
  )
}

const fmt = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`

type SheetPose = { transform: string; clipPath: string; opacity: string }

function sheetPose(offset: number, opacity: number): SheetPose {
  return {
    transform: `translateY(${offset}px)`,
    // Reveal less of the sheet as it slides, keeping its visible bottom above the tabs.
    clipPath: `inset(0px 0px ${Math.max(0, offset)}px round var(--sheet-radius))`,
    opacity: String(opacity),
  }
}

const OPEN_POSE = sheetPose(0, 1)
const ENTER_POSE = sheetPose(18, 0)

function MobileSheet({ id, closing, children }: { id: Sheet; closing: boolean; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // Fade the content where it continues past the visible area, so scrolling is discoverable.
  useEdgeFade(body, 'y', 28, [id])
  const animation = useRef<Animation | null>(null)
  const drag = useRef<{ pointer: number; y: number; offset: number; started: number; height: number; dy: number; moved: boolean } | null>(null)
  const { close, finishClose } = useSheet.getState()

  const animateTo = useCallback((to: SheetPose, duration: number, easing: string, done?: () => void) => {
    const el = sheet.current
    if (!el) return
    // Sample the pose on screen so reversing an animation continues from the current frame.
    const { transform, clipPath, opacity } = getComputedStyle(el)
    const from = el.style.opacity ? { transform, clipPath: clipPath === 'none' ? OPEN_POSE.clipPath : clipPath, opacity } : ENTER_POSE
    animation.current?.cancel()
    animation.current = null
    Object.assign(el.style, to)
    const finish = () => {
      if (to === OPEN_POSE) el.style.removeProperty('clip-path')
      done?.()
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    const motion = el.animate([from, to], { duration, easing })
    animation.current = motion
    motion.onfinish = () => {
      if (animation.current !== motion) return
      animation.current = null
      finish()
    }
  }, [])

  useLayoutEffect(() => {
    const el = sheet.current
    return () => {
      animation.current?.cancel()
      animation.current = null
      if (!el) return
      el.style.removeProperty('transform')
      el.style.removeProperty('clip-path')
      el.style.removeProperty('opacity')
    }
  }, [])

  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    if (closing) {
      drag.current = null
      el.classList.remove('is-dragging')
      animateTo(sheetPose(Math.max(0, el.offsetHeight - 18), 0), 360, 'cubic-bezier(0.32, 0.08, 0.3, 1)', () => finishClose(id))
    } else {
      animateTo(OPEN_POSE, 300, 'cubic-bezier(0.22, 1, 0.36, 1)')
    }
  }, [animateTo, closing, finishClose, id])

  const onHandleDown = (e: PointerEvent<HTMLButtonElement>) => {
    const el = sheet.current
    if (!el || closing || drag.current || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { transform, clipPath, opacity } = getComputedStyle(el)
    const offset = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
    if (animation.current) {
      animation.current.cancel()
      animation.current = null
      Object.assign(el.style, { transform, clipPath, opacity })
    }
    drag.current = { pointer: e.pointerId, y: e.clientY, offset, started: performance.now(), height: el.offsetHeight, dy: 0, moved: false }
    el.classList.add('is-dragging')
  }
  const onHandleMove = (e: PointerEvent<HTMLButtonElement>) => {
    const el = sheet.current
    const d = drag.current
    if (!el || !d || d.pointer !== e.pointerId) return
    d.dy = e.clientY - d.y
    if (Math.abs(d.dy) > 4) d.moved = true
    if (!d.moved) return
    const distance = d.offset + d.dy
    const offset = distance < 0 ? Math.max(-12, distance * 0.15) : Math.min(d.height * 0.86, distance)
    Object.assign(el.style, sheetPose(offset, 1 - Math.max(0, offset / d.height) * 0.5))
  }
  const finishDrag = (e: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    sheet.current?.classList.remove('is-dragging')
    const speed = d.dy / Math.max(1, performance.now() - d.started)
    const dismiss = !d.moved || d.dy > Math.min(140, d.height * 0.28) || (d.dy > 24 && speed > 0.5)
    if (dismiss && !cancelled) close()
    else animateTo(OPEN_POSE, 330, 'cubic-bezier(0.22, 1, 0.36, 1)')
  }

  return (
    <div className="m-sheet glass" ref={sheet} role="dialog" aria-label={id} inert={closing}>
      <button
        type="button"
        className="m-sheet-handle"
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={(e) => finishDrag(e)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onLostPointerCapture={(e) => finishDrag(e, true)}
        onClick={(e) => { if (e.detail === 0) close() }}
        aria-label="Drag down or tap to close"
      >
        <span />
      </button>
      <div className="m-sheet-body edge-fade-y" ref={body}>
        {children}
      </div>
    </div>
  )
}

/** A single bottom sheet shared by the three tabs above the tool dock. */
export function MobileSheets({ readout }: { readout: Readout }) {
  const open = useSheet((s) => s.open)
  const closing = useSheet((s) => s.closing)
  const { close, toggle } = useSheet.getState()
  const live = useLive((s) => (s.status === 'on' ? s.place : null))

  useEffect(() => {
    if (!open || closing) return
    const onScenePress = (e: globalThis.PointerEvent) => {
      if (e.target instanceof HTMLCanvasElement) close()
    }
    window.addEventListener('pointerdown', onScenePress)
    return () => window.removeEventListener('pointerdown', onScenePress)
  }, [close, closing, open])

  const tab = (id: Sheet, label: string, icon: string) => {
    const selected = open === id && !closing
    return (
      <button className={selected ? 'is-on' : ''} onClick={() => toggle(id)} aria-pressed={selected}>
        {Icons[icon]}
        <span>{label}</span>
      </button>
    )
  }

  return (
    <>
      {open && (
        <MobileSheet key={open} id={open} closing={closing}>
          {open === 'weather' && <WeatherPanel readout={readout} />}
          {open === 'time' && (
            <div className="m-time">
              <TimePanel />
              <SeasonPanel temperature={readout.temperature} />
            </div>
          )}
          {open === 'live' && <LiveCard />}
        </MobileSheet>
      )}

      <div className="m-tabs glass" role="tablist">
        {tab('weather', 'Weather', 'cloudy')}
        {tab('time', 'Time', 'sun')}
        {tab('live', live ? live.name : 'Live', 'locate')}
      </div>
    </>
  )
}
