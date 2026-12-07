import { PerformanceMonitor } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { PCFShadowMap } from 'three'
import { Scene } from './Scene'
import { Hud } from '../ui/Hud'
import { Component, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { useDirector } from './director'
import { PROFILES, STEP, useQuality } from './quality'

const bootAt = performance.now()

/** In auto mode, step quality down when frames get slow and back up when there's headroom. */
function AutoQuality() {
  const step = (dir: -1 | 1) => {
    const { mode, level, setAutoLevel } = useQuality.getState()
    // Ignore shader-compile hitches at start-up and throttled background tabs.
    if (mode !== 'auto' || document.hidden || performance.now() - bootAt < 8000) return
    const i = Math.max(0, Math.min(STEP.length - 1, STEP.indexOf(level) + dir))
    setAutoLevel(STEP[i])
  }
  return <PerformanceMonitor bounds={() => [40, 58]} flipflops={4} onDecline={() => step(-1)} onIncline={() => step(1)} />
}

/** Lift the HTML boot screen once the scene has rendered its first frames. */
function useBootScreen() {
  const phase = useDirector((s) => s.phase)
  useEffect(() => {
    if (phase === 'boot') return
    const el = document.getElementById('boot')
    if (!el) return
    el.classList.add('is-done')
    const id = setTimeout(() => el.remove(), 1300)
    return () => clearTimeout(id)
  }, [phase])
}

function SceneUnavailable({ webgl }: { webgl: boolean }) {
  useLayoutEffect(() => {
    document.getElementById('boot')?.remove()
  }, [])

  return (
    <main className="scene-unavailable">
      <div>
        <h1>Weatherform couldn’t start</h1>
        <p role="alert">
          {webgl
            ? 'WebGL 2 is unavailable. Check that your browser supports it and that graphics acceleration is enabled.'
            : 'The 3D scene couldn’t load.'}
        </p>
        <button type="button" onClick={() => window.location.reload()}>Reload Weatherform</button>
      </div>
    </main>
  )
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean; webgl: boolean }> {
  state = { failed: false, webgl: false }

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, webgl: error instanceof Error && /webgl/i.test(error.message) }
  }

  render() {
    return this.state.failed ? <SceneUnavailable webgl={this.state.webgl} /> : this.props.children
  }
}

function Simulator() {
  const level = useQuality((s) => s.level)
  useBootScreen()
  return (
    <>
      <Canvas
        dpr={[1, PROFILES[level].dpr]}
        shadows={{ type: PCFShadowMap }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 38, near: 0.1, far: 1200, position: [17, 10, 19] }}
      >
        <AutoQuality />
        <Scene />
      </Canvas>
      <Hud />
    </>
  )
}

export default function App() {
  return (
    <SceneBoundary>
      <Simulator />
    </SceneBoundary>
  )
}
