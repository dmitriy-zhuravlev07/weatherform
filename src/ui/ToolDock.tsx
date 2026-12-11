import { useRef } from 'react'
import { type Tool, useWeather } from '../sim/weatherStore'
import { useDirector } from '../app/director'
import { useEdgeFade, useScrollNudge } from './useEdgeFade'
import { Segmented, Slider } from './controls'
import { Icons } from './icons'

export const TOOLS: { id: Tool; label: string; key: string; icon: string; hint: string }[] = [
  { id: 'orbit', label: 'Look', key: '1', icon: 'orbit', hint: 'Drag to rotate · scroll to zoom' },
  { id: 'cloud', label: 'Cloud', key: '2', icon: 'cloud', hint: 'Click to place · drag a cloud to move it · scroll over it to resize' },
  { id: 'rain', label: 'Rain', key: '3', icon: 'rain', hint: 'Click a cloud to make it rain, again for a storm · below 0° it snows' },
  { id: 'lightning', label: 'Strike', key: '4', icon: 'lightning', hint: 'Click to strike · lightning loves roofs, the mill and treetops' },
  { id: 'wind', label: 'Wind', key: '5', icon: 'wind', hint: '' },
  { id: 'fog', label: 'Fog', key: '6', icon: 'fogTool', hint: 'Paint low fog · it drifts and burns off in sun and wind' },
  { id: 'clear', label: 'Erase', key: '7', icon: 'clear', hint: 'Click a cloud to dissolve it · Shift+click clears the sky' },
]

function ToolOptions({ tool }: { tool: Tool }) {
  const o = useWeather((s) => s.options)
  const setOptions = useWeather((s) => s.setOptions)
  if (tool === 'wind')
    return (
      <div className="tool-options glass">
        <Segmented
          label="Wind mode"
          value={o.windMode}
          onChange={(windMode) => setOptions({ windMode })}
          options={[
            { id: 'path', label: 'Follow path' },
            { id: 'gust', label: 'Straight gust' },
          ]}
        />
        <Slider label="Strength" value={o.windStrength} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(windStrength) => setOptions({ windStrength })} />
      </div>
    )
  if (tool === 'cloud')
    return (
      <div className="tool-options glass">
        <Segmented
          label="Cloud type"
          value={o.cloudKind}
          onChange={(cloudKind) => setOptions({ cloudKind })}
          options={[
            { id: 'fair', label: 'Fair' },
            { id: 'rain', label: 'Rain' },
            { id: 'storm', label: 'Storm' },
          ]}
        />
      </div>
    )
  if (tool === 'fog')
    return (
      <div className="tool-options glass">
        <Slider label="Brush size" value={o.fogSize} min={0.8} max={2.6} step={0.05} format={(v) => (v < 1.3 ? 'Small' : v < 2 ? 'Medium' : 'Large')} onChange={(fogSize) => setOptions({ fogSize })} />
      </div>
    )
  return null
}

/** Bottom dock: tools with contextual options above and a short hint. */
export function ToolDock() {
  const scroller = useRef<HTMLDivElement>(null)
  useEdgeFade(scroller, 'x', 36)
  const ready = useDirector((s) => s.phase === 'ready')
  useScrollNudge(scroller, 'dock', ready)
  const tool = useWeather((s) => s.tool)
  const windMode = useWeather((s) => s.options.windMode)
  const setTool = useWeather((s) => s.setTool)
  const clearAll = useWeather((s) => s.clearAll)
  const t = TOOLS.find((x) => x.id === tool)!
  const hint =
    tool === 'wind'
      ? windMode === 'path'
        ? 'Hold and move — the wind follows your cursor · Shift for a straight gust'
        : 'Drag an arrow — longer means stronger · click for a quick puff'
      : t.hint

  return (
    <div className="dock-area">
      <ToolOptions tool={tool} />
      <div className="dock glass" role="toolbar" aria-label="Weather tools">
        <div className="dock-scroll edge-fade-x" ref={scroller}>
        {TOOLS.map((x) => (
          <button key={x.id} className={`tool ${tool === x.id ? 'is-on' : ''}`} onClick={() => setTool(x.id)} aria-pressed={tool === x.id} data-tip={`${x.label}  ${x.key}`}>
            {Icons[x.icon]}
            <span>{x.label}</span>
          </button>
        ))}
        <span className="dock-sep" />
        <button className="tool tool--danger" onClick={clearAll} data-tip="Clear everything  C">
          {Icons.reset}
          <span>Reset</span>
        </button>
        </div>
      </div>
      <div className="tool-hint" key={tool + windMode}>
        {hint}
        {tool !== 'orbit' && <span className="tool-hint-2"> · right/wheel-drag rotates</span>}
      </div>
    </div>
  )
}

/** Screen-space preview of a wind stroke (path or gust arrow). */
export function StrokeOverlay() {
  const stroke = useWeather((s) => s.stroke)
  if (!stroke || stroke.mode !== 'gust' || stroke.points.length === 0) return null
  const pts = stroke.points
  const [x1, y1] = pts[pts.length - 1]
  const [x0, y0] = pts[Math.max(0, pts.length - (stroke.mode === 'gust' ? 2 : 4))]
  const a = Math.atan2(y1 - y0, x1 - x0)
  const head = 14
  const arrow = `M ${x1 - Math.cos(a - 0.5) * head} ${y1 - Math.sin(a - 0.5) * head} L ${x1} ${y1} L ${x1 - Math.cos(a + 0.5) * head} ${y1 - Math.sin(a + 0.5) * head}`
  const line = pts.map(([x, y]) => `${x},${y}`).join(' ')
  const show = pts.length > 1 && Math.hypot(x1 - pts[0][0], y1 - pts[0][1]) > 10
  return (
    <svg className="stroke-overlay">
      <polyline className="glow" points={line} strokeWidth={14} />
      <polyline points={line} strokeWidth={4} />
      {show && <path d={arrow} strokeWidth={4} />}
      <circle cx={pts[0][0]} cy={pts[0][1]} r={5} fill="#fff" />
    </svg>
  )
}
