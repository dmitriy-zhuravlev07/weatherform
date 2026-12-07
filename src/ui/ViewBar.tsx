import { useEffect, useRef, useState } from 'react'
import { useDirector, VIEWS } from '../app/director'
import { type QualityMode, useQuality } from '../app/quality'
import { Segmented } from './controls'
import { Icons } from './icons'
import { useEdgeFade } from './useEdgeFade'

const NAMES = Object.keys(VIEWS)

/** Top-centre camera bookmarks: smooth flights to the island's best angles. */
export function ViewBar() {
  const scroller = useRef<HTMLDivElement>(null)
  useEdgeFade(scroller, 'x', 24)
  const view = useDirector((s) => s.view)
  const touring = useDirector((s) => s.touring)
  const fly = useDirector((s) => s.fly)
  return (
    <div className="viewbar glass" role="toolbar" aria-label="Camera views">
      <div className="viewbar-scroll edge-fade-x" ref={scroller}>
      {NAMES.map((n, i) => (
        <button key={n} className={view === n ? 'is-on' : ''} onClick={() => fly(n)} data-tip={`${VIEWS[n].label}  V`} data-tip-pos="below">
          {VIEWS[n].label}
          {i === 0 && touring && <span className="tour-dot" aria-label="Touring" />}
        </button>
      ))}
      </div>
    </div>
  )
}

/** Next bookmark (hotkey V). */
export function nextView() {
  const { view, fly } = useDirector.getState()
  const i = view ? NAMES.indexOf(view) : -1
  fly(NAMES[(i + 1) % NAMES.length])
}

const MODES: { id: QualityMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
]

/** Gear button + popover: quality, miniature focus, idle tour. */
export function SettingsButton() {
  const [open, setOpen] = useState(false)
  const q = useQuality()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <div className="settings" ref={ref}>
      <button className={`icon-btn ${open ? 'is-active' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Settings" aria-expanded={open} data-tip={open ? undefined : 'Settings'} data-tip-pos="below">
        {Icons.settings}
      </button>
      {open && (
        <div className="settings-pop glass" role="dialog" aria-label="Settings">
          <div className="settings-label">
            Graphics
            {q.mode === 'auto' && <span className="settings-hint">now {q.level}</span>}
          </div>
          <Segmented label="Graphics quality" value={q.mode} onChange={q.setMode} options={MODES} />
          <button className={`toggle ${q.miniature ? 'is-on' : ''}`} onClick={() => q.setMiniature(!q.miniature)} aria-pressed={q.miniature}>
            <span className="toggle-track" />
            Miniature focus
          </button>
          <button className={`toggle ${q.idleTour ? 'is-on' : ''}`} onClick={() => q.setIdleTour(!q.idleTour)} aria-pressed={q.idleTour}>
            <span className="toggle-track" />
            Slow tour when idle
          </button>
        </div>
      )}
    </div>
  )
}
