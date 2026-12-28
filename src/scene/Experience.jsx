import { Canvas, useFrame } from '@react-three/fiber'
import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { selectQuality, useApp } from '../store/useApp'
import Director from './Director'
import Effects from './Effects'
import { CAM_Y } from './live'
import { getScene, SCENES } from './scenes/catalog'

// Fixed pixel ratio per tier. It is never nudged frame-to-frame, because every
// resolution change reallocates the canvas + effect buffers (that was the blink).
const DPR = { high: 1.5, balanced: 1.2, low: 1 }

// One lazily loaded chunk per world, so visiting the rose never downloads the jungle.
const WORLDS = Object.fromEntries(SCENES.map((s) => [s.id, lazy(s.load)]))

/**
 * 'auto' quality: watch the frame rate in 3 s windows once the experience starts.
 * Two slow windows in a row step the tier down once. It never steps back up,
 * so the scene settles instead of flip-flopping.
 */
function AutoQuality() {
  const acc = useRef({ t: 0, n: 0, slow: 0, cooldown: 4 })
  useFrame((_, dt) => {
    const s = useApp.getState()
    if (s.settings.quality !== 'auto' || s.phase === 'intro' || document.hidden) return
    const a = acc.current
    if (a.cooldown > 0) {
      a.cooldown -= dt
      return
    }
    a.t += Math.min(dt, 0.25)
    a.n++
    if (a.t < 3) return
    const fps = a.n / a.t
    a.t = 0
    a.n = 0
    a.slow = fps < 40 ? a.slow + 1 : 0
    if (a.slow >= 2) {
      a.slow = 0
      a.cooldown = 6 // let the new tier settle before judging again
      s.degradeQuality()
    }
  })
  return null
}

/** Calls onReady after a few frames have been drawn (used for the intro and the scene veil). */
function ReadySignal({ onReady }) {
  const frames = useRef(0)
  useFrame(() => {
    frames.current++
    if (frames.current === 3) onReady?.()
  })
  return null
}

function Experience({ onReady }) {
  const quality = useApp(selectQuality)
  const wanted = getScene(useApp((s) => s.settings.scene)).id
  const roseStyle = useApp((s) => s.settings.roseStyle)
  const [shown, setShown] = useState(wanted)
  const [veil, setVeil] = useState(false)
  const world = getScene(shown)
  const World = WORLDS[shown]

  // Switching worlds: fade to black, swap while hidden, fade back in once the new one draws.
  useEffect(() => {
    if (wanted === shown) return
    setVeil(true)
    const t = setTimeout(() => setShown(wanted), 700)
    return () => clearTimeout(t)
  }, [wanted, shown])
  const onWorldReady = useCallback(() => setVeil(false), [])

  return (
    <>
      <Canvas
        className="scene-canvas"
        shadows="soft"
        dpr={DPR[quality] ?? 1.2}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 46, near: 0.1, far: 240, position: [0, CAM_Y, 7] }}
      >
        <AutoQuality />
        <Director />
        <Suspense fallback={null}>
          <World key={shown} quality={quality} />
          <ReadySignal key={`ready-${shown}`} onReady={onWorldReady} />
        </Suspense>
        <Effects quality={quality} preset={(roseStyle !== 'classic' && world.codeEffects) || world.effects} />
        <ReadySignal onReady={onReady} />
      </Canvas>
      <div className={`scene-veil ${veil ? 'is-on' : ''}`} aria-hidden />
    </>
  )
}

// Memoised: opening panels, moving sliders or changing songs never re-renders the 3D tree.
export default memo(Experience)
