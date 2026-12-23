import { useState } from 'react'
import { HEAT_WARMTH, type PresetName, weather } from '../sim/weather'
import { useWeather } from '../sim/weatherStore'
import { Dial, Slider } from './controls'
import { Icons } from './icons'
import { compass, type Readout } from './useReadout'

const PRESETS: { id: PresetName; label: string; icon: string }[] = [
  { id: 'clear', label: 'Clear', icon: 'sun' },
  { id: 'cloudy', label: 'Cloudy', icon: 'cloudy' },
  { id: 'windy', label: 'Windy', icon: 'wind' },
  { id: 'rain', label: 'Rain', icon: 'rain' },
  { id: 'storm', label: 'Storm', icon: 'storm' },
  { id: 'snow', label: 'Snow', icon: 'snow' },
  { id: 'fog', label: 'Fog', icon: 'fog' },
  { id: 'heat', label: 'Heatwave', icon: 'heat' },
]

const pct = (v: number) => `${Math.round(v * 100)}%`

/** Current conditions, presets and intensity controls for every phenomenon. */
export function WeatherPanel({ readout }: { readout: Readout }) {
  const [open, setOpen] = useState(true)
  const [more, setMore] = useState(false)
  const preset = useWeather((s) => s.preset)
  const st = useWeather((s) => s.settings)
  const { applyPreset, set } = useWeather.getState()

  // Temperature slider shows the actual air temperature; dragging sets the offset from the seasonal base.
  const temp = weather.absTemp ?? weather.baseTemp + st.tempOffset + st.heat * HEAT_WARMTH

  return (
    <div className={`weather-panel glass ${open ? '' : 'is-collapsed'}`}>
      <button className="wx-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="wx-icon">{Icons[readout.icon]}</div>
        <div>
          <div className="wx-cond">{readout.condition}</div>
          <div className="wx-meta">
            Wind {Math.round(readout.windKmh)} km/h {compass(readout.windDir)}
          </div>
        </div>
        <div className="wx-temp" style={{ marginLeft: 'auto' }}>
          {Math.round(readout.temperature)}°
        </div>
        <div className="wx-chev">{Icons.chevron}</div>
      </button>

      <div className="wx-body">
        <div className="section-label">Presets</div>
        <div className="presets">
          {PRESETS.map((p) => (
            <button key={p.id} className={`preset ${preset === p.id ? 'is-on' : ''}`} onClick={() => applyPreset(p.id)}>
              {Icons[p.icon]}
              {p.label}
            </button>
          ))}
        </div>

        <Slider
          label="Temperature"
          value={temp}
          min={-15}
          max={38}
          step={0.5}
          format={(v) => `${Math.round(v)}°C`}
          fill="linear-gradient(90deg, #8fd0ff, #fff3dc 45%, #ffcf7a 75%, #ff8f63)"
          onChange={(v) => set({ tempOffset: v - weather.baseTemp - st.heat * HEAT_WARMTH })}
        />
        <div className="wind-row">
          <Slider label="Wind" value={st.wind} min={0} max={1} format={(v) => `${Math.round(v * 62)} km/h`} onChange={(v) => set({ wind: v })} />
          <Dial label="Wind direction" value={st.windDir} gust={st.wind} onChange={(v) => set({ windDir: v })} />
        </div>
        <Slider label="Cloud cover" value={st.coverage} min={0} max={1} format={pct} onChange={(v) => set({ coverage: v })} />

        <button className="more-btn" onClick={() => setMore(!more)} aria-expanded={more}>
          {more ? 'Fewer controls' : 'Fog, heat and storms'}
          {Icons.chevron}
        </button>
        {more && (
          <div className="more">
            <Slider
              label="Fog"
              value={st.fog}
              min={0}
              max={1}
              format={pct}
              fill="linear-gradient(90deg, rgba(220,230,240,0.35), #e6edf5)"
              onChange={(v) => set({ fog: v })}
            />
            <Slider
              label="Sun heat"
              value={st.heat}
              min={0}
              max={1}
              format={pct}
              fill="linear-gradient(90deg, rgba(255,207,122,0.4), #ff9a5a)"
              onChange={(v) => set({ heat: v })}
            />
            <Slider
              label="Rain & snow strength"
              value={st.precipitation}
              min={0}
              max={1}
              format={pct}
              fill="linear-gradient(90deg, rgba(143,214,255,0.4), #8fd6ff)"
              onChange={(v) => set({ precipitation: v })}
            />
            <Slider
              label="Lightning in storms"
              value={st.stormActivity}
              min={0}
              max={1}
              format={pct}
              fill="linear-gradient(90deg, rgba(200,190,255,0.4), #d9d2ff)"
              onChange={(v) => set({ stormActivity: v })}
            />
          </div>
        )}
      </div>
    </div>
  )
}
