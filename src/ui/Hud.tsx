import { useEffect, useState, type MouseEvent } from 'react'
import { useAudio } from '../audio/store'
import { useDirector } from '../app/director'
import { nextView, SettingsButton, ViewBar } from './ViewBar'
import { useSim } from '../sim/store'
import { useWeather } from '../sim/weatherStore'
import { Icons } from './icons'
import { focusLiveSearch, LiveCard, LiveExitToast } from './LivePanel'
import { SeasonPanel } from './SeasonPanel'
import { TimePanel } from './TimePanel'
import { StrokeOverlay, TOOLS, ToolDock } from './ToolDock'
import { useGlassTint } from './useGlassTint'
import { useReadout } from './useReadout'
import { WeatherPanel } from './WeatherPanel'
import { MobileSheets, MobileStatus } from './MobileSheets'
import { useIsMobile } from './useMedia'
import './ui.css'

const SHORTCUTS: [string, string][] = [
  ['1 – 7', 'Tools'],
  ['C', 'Clear all weather'],
  ['Space', 'Pause / play time'],
  ['H', 'Hide interface'],
  ['F', 'Fullscreen'],
  ['L', 'Search a city (live)'],
  ['M', 'Sound on / off'],
  ['V', 'Next camera view'],
  ['?', 'This help'],
  ['Right / wheel drag', 'Rotate (any tool)'],
  ['Scroll', 'Zoom'],
]

const GESTURES: [string, string][] = [
  ['1 finger', 'Use the selected tool'],
  ['Swipe with 2 fingers', 'Rotate (any tool)'],
  ['Pinch', 'Zoom'],
  ['Look tool', '1 finger rotates too'],
  ['Weather · Time · Live', 'Panels at the bottom'],
]

/** How each weather tool is used (verb adapts to mouse / touch). */
const HOW = (tap: string): { icon: string; name: string; text: string }[] => [
  { icon: 'cloud', name: 'Cloud', text: `${tap} where you want a cloud. Choose fair, rain or storm above the dock; drag a cloud to move it.` },
  { icon: 'rain', name: 'Rain', text: `${tap} a cloud to make it rain, again for a storm. Below 0° it snows.` },
  { icon: 'lightning', name: 'Strike', text: `${tap} anywhere. Lightning loves roofs, the mill and treetops, and can start fires.` },
  { icon: 'wind', name: 'Wind', text: 'Hold and move: the wind follows you. Switch to Straight gust to throw one arrow.' },
  { icon: 'fogTool', name: 'Fog', text: 'Drag over the valley to paint low fog. Sun and wind slowly burn it off.' },
  { icon: 'clear', name: 'Erase', text: `${tap} a cloud to dissolve it. Reset clears every effect at once.` },
]

function Help({ onClose, mobile }: { onClose: () => void; mobile: boolean }) {
  return (
    <div className="help-backdrop" onClick={onClose}>
      <div className="help glass" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Help">
        <div className="help-head">
          <h2>
            <Logo /> Weatherform
          </h2>
          <button className="icon-btn help-close" onClick={onClose} aria-label="Close help">
            {Icons.close}
          </button>
        </div>
        <div className="help-body" tabIndex={0}>
          <p>
            A tiny floating valley you can play weather on. Paint clouds, rain and fog, steer the wind with your {mobile ? 'finger' : 'mouse'},
            call down lightning, scrub the time of day and spin the seasons.
          </p>
          <h3>Making weather</h3>
          <p className="help-lead">
            Pick a tool in the dock at the bottom, then {mobile ? 'tap' : 'click'} on the island where you want it. The panels set the bigger picture:
            presets and intensity sliders for the whole sky, time of day and seasons, and Live to bring in a real city's weather.
          </p>
          <div className="help-tools">
            {HOW(mobile ? 'Tap' : 'Click').map((t) => (
              <div className="help-tool" key={t.name}>
                <span className="help-tool-icon">{Icons[t.icon]}</span>
                <div>
                  <b>{t.name}</b>
                  <span>{t.text}</span>
                </div>
              </div>
            ))}
          </div>
          <h3>{mobile ? 'Gestures' : 'Controls'}</h3>
          <div className="help-grid">
            {(mobile ? GESTURES : SHORTCUTS).map(([k, v]) => (
              <div className="help-row" key={k}>
                <span>{v}</span>
                <b>
                  <kbd>{k}</kbd>
                </b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** All on-screen interface. */
export function Hud() {
  const [hidden, setHidden] = useState(false)
  const [help, setHelp] = useState(false)
  const readout = useReadout()
  useGlassTint()
  const intro = useDirector((s) => s.phase !== 'ready')
  const mobile = useIsMobile()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const t = TOOLS.find((x) => x.key === e.key)
      if (t) useWeather.getState().setTool(t.id)
      else if (k === 'escape') {
        setHelp(false)
        useWeather.getState().setTool('orbit')
      } else if (k === 'h') setHidden((h) => !h)
      else if (k === 'f') toggleFullscreen()
      else if (k === 'c') useWeather.getState().clearAll()
      else if (k === 'l') {
        // Don't let the key land in the search box that opens with focus.
        e.preventDefault()
        focusLiveSearch()
      }
      else if (k === 'm') useAudio.getState().toggle()
      else if (k === 'v') nextView()
      else if (e.key === '?') setHelp((h) => !h)
      else if (k === ' ') {
        e.preventDefault()
        const s = useSim.getState()
        s.setPaused(!s.paused)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div onClick={releaseFocus} className={`hud ${hidden ? 'is-hidden' : ''} ${intro ? 'is-intro' : ''} ${mobile ? 'is-mobile' : ''}`}>
      <div className="topbar">
        <div className="brand">
          <Logo />
          <div className="brand-name">Weatherform</div>
        </div>
        {mobile && <MobileStatus readout={readout} />}
        <div className="topbar-right">
        <LiveExitToast />
        <div className="topbar-actions glass">
          <SoundControl />
          <span className="topbar-sep" />
          <SettingsButton />
          <button className="icon-btn" onClick={() => setHelp(true)} aria-label="Help" data-tip="Help  ?" data-tip-pos="below">
            {Icons.help}
          </button>
          {!mobile && (
            <button className="icon-btn" onClick={toggleFullscreen} aria-label="Fullscreen" data-tip="Fullscreen  F" data-tip-pos="below">
              {Icons.fullscreen}
            </button>
          )}
          <button className="icon-btn" onClick={() => setHidden(true)} aria-label="Hide interface" data-tip="Hide UI  H" data-tip-pos="below">
            {Icons.eyeOff}
          </button>
        </div>
        </div>
      </div>


      <ViewBar />
      {mobile ? (
        <MobileSheets readout={readout} />
      ) : (
        <>
          <div className="right-stack">
            <WeatherPanel readout={readout} />
            <LiveCard />
          </div>
          <div className="left-stack">
            <SeasonPanel />
            <TimePanel />
          </div>
        </>
      )}
      <ToolDock />
      <StrokeOverlay />

      {hidden && (
        <div className="hud-peek">
          <button className="icon-btn glass" onClick={() => setHidden(false)} aria-label="Show interface" data-tip="Show UI  H" data-tip-pos="below">
            {Icons.eye}
          </button>
        </div>
      )}
      {help && <Help mobile={mobile} onClose={() => setHelp(false)} />}
    </div>
  )
}

/** Sound toggle; while on, a small volume slider slides out next to it. */
function SoundControl() {
  const on = useAudio((s) => s.on)
  const volume = useAudio((s) => s.volume)
  const { toggle, setVolume } = useAudio.getState()
  return (
    <div className={`sound ${on ? 'is-on' : ''}`}>
      <button className="icon-btn" onClick={toggle} aria-label={on ? 'Mute' : 'Sound on'} aria-pressed={on} data-tip={on ? 'Mute  M' : 'Sound on  M'} data-tip-pos="below">
        {on ? Icons.volume : Icons.volumeOff}
      </button>
      {on && (
        <input
          className="vol"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Volume"
          style={{ ['--v' as string]: `${volume * 100}%` }}
        />
      )}
    </div>
  )
}

/** Brand mark: a sun over a small floating island with a peak, drawn in one light stroke. */
function Logo() {
  return (
    <svg className="logo" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="logo-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe3a3" />
          <stop offset="1" stopColor="#ffb86b" />
        </linearGradient>
        <linearGradient id="logo-land" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#bfe6ff" />
        </linearGradient>
      </defs>
      <circle cx="25.5" cy="12.5" r="5.2" fill="url(#logo-sun)" />
      <path d="M6 23.5 15 12l4.6 5.6 2.6-3 8.8 9" fill="none" stroke="url(#logo-land)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 23.5h30l-6.5 6.2c-1 .9-2.2 1.3-3.5 1.3h-10.6c-1.3 0-2.5-.4-3.5-1.3Z" fill="url(#logo-land)" opacity="0.92" />
      <path d="M17 34.5h6" stroke="#bfe6ff" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
    </svg>
  )
}

/** After a mouse or touch click, let go of the button: otherwise the next shortcut key lights up its focus ring. */
function releaseFocus(e: MouseEvent) {
  // detail is 0 when the click came from the keyboard; that focus must stay.
  if (e.detail > 0 && e.target instanceof Element) e.target.closest('button')?.blur()
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen().catch(() => {})
}
