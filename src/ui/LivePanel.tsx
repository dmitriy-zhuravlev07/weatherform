import { useEffect, useRef, useState } from 'react'
import { loadRecent, locateMe, type Place, searchPlaces, useLive, WMO, wmoIcon } from '../sim/live'
import { compass } from './useReadout'
import { Icons } from './icons'

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'Updated just now' : `Updated ${m} min ago`
}

const localTime = (offset: number) => {
  const d = new Date(Date.now() + offset * 1000)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

const isNight = (h: number) => h < 6 || h >= 19

/** Hotkey L focuses the card's search box. */
export const focusLiveSearch = () => window.dispatchEvent(new Event('wf:live-focus'))

/** City search with an upward dropdown (the card sits at the bottom of the screen). */
function CitySearch({ autoFocus, onPick, compact }: { autoFocus?: boolean; onPick: (p: Place) => void; compact?: boolean }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [active, setActive] = useState(0)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) input.current?.focus()
    const f = () => input.current?.focus()
    window.addEventListener('wf:live-focus', f)
    return () => window.removeEventListener('wf:live-focus', f)
  }, [autoFocus])

  useEffect(() => {
    if (q.trim().length < 3) {
      setResults([])
      setError(null)
      setSearching(false)
      return
    }
    const ctl = new AbortController()
    setSearching(true)
    const id = setTimeout(async () => {
      try {
        const r = await searchPlaces(q, ctl.signal)
        setResults(r)
        setActive(0)
        setError(r.length ? null : 'No places found')
      } catch (e) {
        if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : 'Search failed')
      } finally {
        if (!ctl.signal.aborted) setSearching(false)
      }
    }, 250)
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
  }, [q])

  const pick = (p: Place) => {
    setQ('')
    setResults([])
    input.current?.blur()
    onPick(p)
  }

  const [locating, setLocating] = useState(false)
  const locate = async () => {
    setError(null)
    setLocating(true)
    try {
      pick(await locateMe())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get your location')
    } finally {
      setLocating(false)
    }
  }

  const short = q.trim().length > 0 && q.trim().length < 3
  return (
    <div className={`city-search ${compact ? 'is-compact' : ''}`}>
      {(results.length > 0 || error || short) && (
        <div className="city-drop">
          {results.length > 0 ? (
            <ul role="listbox" aria-label="Places">
              {results.map((r, i) => (
                <li key={`${r.lat},${r.lon}`}>
                  <button className={i === active ? 'is-active' : ''} onMouseEnter={() => setActive(i)} onClick={() => pick(r)} role="option" aria-selected={i === active}>
                    <span>{r.name}</span>
                    <small>{r.detail}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="city-drop-note">{short ? 'Keep typing…' : error}</div>
          )}
        </div>
      )}
      <div className="city-input">
        <span className="city-input-icon">{searching || locating ? <span className="live-spinner" /> : Icons.search}</span>
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'ArrowDown') setActive((a) => Math.min(results.length - 1, a + 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1))
            else if (e.key === 'Enter' && results[active]) pick(results[active])
            else if (e.key === 'Escape') {
              setQ('')
              input.current?.blur()
            } else return
            e.preventDefault()
          }}
          placeholder="Search any city…"
          aria-label="Search a city"
          spellCheck={false}
        />
        <button className="city-locate" onClick={locate} aria-label="Use my location" data-tip="Use my location">
          {Icons.locate}
        </button>
      </div>
    </div>
  )
}

/** Bottom-right card: invitation + search when off, the live reading with a short forecast when on. */
export function LiveCard() {
  const { status, place, data, error, start, stop } = useLive()
  const [, tick] = useState(0)
  const [changing, setChanging] = useState(false)
  const [recent, setRecent] = useState<Place[]>(loadRecent)

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (status === 'on') setRecent(loadRecent())
  }, [status])

  const pick = (p: Place) => {
    setChanging(false)
    start(p)
  }

  const on = (status === 'on' || status === 'loading') && place

  if (!on)
    return (
      <div className="live-card glass">
        <div className="live-card-head">
          <span className="live-badge">
            <span className="live-dot" /> Live
          </span>
          <span className="live-card-title">Real weather</span>
        </div>
        <p className="live-card-text">Bring in any city's sky, local time and season.</p>
        <CitySearch onPick={pick} />
        {recent.length > 0 && (
          <div className="live-recent">
            {recent.map((r) => (
              <button key={`${r.lat},${r.lon}`} onClick={() => pick(r)}>
                {r.name}
              </button>
            ))}
          </div>
        )}
        {error && <div className="live-error">{error}</div>}
      </div>
    )

  const night = data ? isNight(Number(localTime(data.utcOffset).slice(0, 2))) : false
  const slots = data ? [2, 4, 6, 8, 10].map((i) => data.hourly[i]).filter(Boolean) : []

  return (
    <div className="live-card glass is-on">
      <div className="live-card-head">
        <span className="live-badge is-on">
          <span className={`live-dot ${status === 'loading' ? 'is-loading' : 'is-live'}`} /> Live
        </span>
        <span className="live-card-actions">
          <button className="icon-btn icon-btn--sm" onClick={() => setChanging((c) => !c)} aria-label="Change city" data-tip="Change city">
            {Icons.search}
          </button>
          <button className="icon-btn icon-btn--sm" onClick={stop} aria-label="Stop live weather and go back to manual" data-tip="Stop live">
            {Icons.reset}
          </button>
        </span>
      </div>

      <div className="live-now">
        <div className="live-now-icon">{data ? Icons[wmoIcon(data.code, night)] : <span className="live-spinner" />}</div>
        <div className="live-now-text">
          <div className="live-place">{place.name}</div>
          <div className="live-detail">{data ? `${WMO[data.code] ?? 'Weather'} · ${localTime(data.utcOffset)} local` : 'Fetching the sky…'}</div>
        </div>
        {data && <div className="live-temp">{Math.round(data.temperature)}°</div>}
      </div>

      {changing ? (
        <CitySearch autoFocus compact onPick={pick} />
      ) : (
        data && (
          <>
            <div className="live-hours">
              <div className="live-hour is-now">
                <span>Now</span>
                {Icons[wmoIcon(data.code, night)]}
                <b>{Math.round(data.temperature)}°</b>
              </div>
              {slots.map((h) => (
                <div className="live-hour" key={h.hour}>
                  <span>{String(h.hour).padStart(2, '0')}</span>
                  {Icons[wmoIcon(h.code, isNight(h.hour))]}
                  <b>{Math.round(h.temperature)}°</b>
                </div>
              ))}
            </div>
            <div className="live-foot">
              <span>
                Wind {Math.round(data.windKmh)} km/h {compass((data.windFrom + 90) % 360)}
              </span>
              <span>{ago(data.fetchedAt)}</span>
            </div>
          </>
        )
      )}
      {data && (
        <div className="live-source">
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo</a>
          <span aria-hidden="true"> · </span>
          <a href="https://open-meteo.com/en/licence" target="_blank" rel="noreferrer">CC BY 4.0</a>
        </div>
      )}
    </div>
  )
}

/** Short notice after a manual change ended live mode (sits in the top bar). */
export function LiveExitToast() {
  const exited = useLive((s) => s.exited)
  const { resume, dismissExit } = useLive.getState()
  useEffect(() => {
    if (!exited) return
    const id = setTimeout(dismissExit, 6000)
    return () => clearTimeout(id)
  }, [exited, dismissExit])
  if (!exited) return null
  return (
    <div className="live-toast glass" key={exited.at}>
      <span className="live-dot is-off" />
      Live paused: you took the controls
      <button className="text-btn text-btn--accent" onClick={resume}>
        Resume {exited.place.name}
      </button>
    </div>
  )
}
