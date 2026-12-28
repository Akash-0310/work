import { AnimatePresence, motion } from 'framer-motion'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { muteAmbient, setAmbient } from './audio/ambient'
import { setMusicVolume } from './audio/engine'
import { getMood } from './lib/moods'
import { getScene } from './scene/scenes/catalog'
import { useApp } from './store/useApp'
import { useLibrary } from './store/useLibrary'
import { usePlayer } from './store/usePlayer'
import Dock from './ui/Dock'
import Intro from './ui/Intro'
import Lightbox from './ui/Lightbox'
import MemoriesPanel from './ui/MemoriesPanel'
import MoodPanel from './ui/MoodPanel'
import MoodScreen from './ui/MoodScreen'
import MusicPanel from './ui/MusicPanel'
import MusicPlayer from './ui/MusicPlayer'
import { CinematicControls, DropOverlay, EmptyMemories, GalleryBar, Hint, MessageOverlay, Toasts } from './ui/Overlays'
import { usePanelEscape } from './ui/Panel'
import ScenesPanel from './ui/ScenesPanel'
import SettingsPanel from './ui/SettingsPanel'
import Slideshow from './ui/Slideshow'

// The 3D world is the heaviest part, so it loads in its own chunk behind the intro.
const Experience = lazy(() => import('./scene/Experience'))

function supportsWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export default function App() {
  const phase = useApp((s) => s.phase)
  const panel = useApp((s) => s.panel)
  const cinematic = useApp((s) => s.cinematic)
  const mood = useApp((s) => s.mood)
  const musicVolume = useApp((s) => s.settings.musicVolume)
  const ambient = useApp((s) => s.settings.ambient)
  const ambientVolume = useApp((s) => s.settings.ambientVolume)
  const silentWorld = useApp((s) => getScene(s.settings.scene).silent === true)
  const songs = useLibrary((s) => s.songs)
  const [sceneReady, setSceneReady] = useState(false)
  const [webgl] = useState(supportsWebGL)
  usePanelEscape()
  const onSceneReady = useCallback(() => setSceneReady(true), [])

  useEffect(() => {
    useLibrary
      .getState()
      .load()
      .catch((e) => useApp.getState().toast(e.message, 'error'))
  }, [])

  useEffect(() => setMusicVolume(musicVolume), [musicVolume])
  useEffect(() => {
    if (phase !== 'intro') setAmbient(ambient, ambientVolume)
  }, [ambient, ambientVolume, phase])
  // some worlds (beach, rain) keep the background ambience muted
  useEffect(() => muteAmbient(silentWorld), [silentWorld])
  useEffect(() => usePlayer.getState().refreshQueue(), [songs])
  useEffect(() => {
    if (!webgl) setSceneReady(true)
  }, [webgl])

  const m = getMood(mood)
  const experience = phase === 'experience'

  return (
    <div className="app" style={{ '--accent': m.color, '--accent-glow': m.glow }}>
      {webgl ? (
        <Suspense fallback={null}>
          <Experience onReady={onSceneReady} />
        </Suspense>
      ) : (
        <div
          style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 70% 20%, #2a2050, #02030a 60%)' }}
          aria-hidden
        />
      )}

      <AnimatePresence>{phase === 'intro' && <Intro key="intro" ready={sceneReady} />}</AnimatePresence>
      <AnimatePresence>{phase === 'mood' && <MoodScreen key="mood" />}</AnimatePresence>

      <AnimatePresence>
        {experience && !cinematic && (
          <motion.div key="hud" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.8 } }}>
            <div className="brand">for you</div>
            <Hint />
            <Dock />
            <MusicPlayer />
            <GalleryBar />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {experience && !cinematic && panel === 'worlds' && <ScenesPanel key="p-worlds" />}
        {experience && !cinematic && panel === 'memories' && <MemoriesPanel key="p-mem" />}
        {experience && !cinematic && panel === 'music' && <MusicPanel key="p-music" />}
        {experience && !cinematic && panel === 'mood' && <MoodPanel key="p-mood" />}
        {experience && !cinematic && panel === 'settings' && <SettingsPanel key="p-set" />}
      </AnimatePresence>

      {experience && <Slideshow />}
      <MessageOverlay />
      <Lightbox />
      <EmptyMemories />
      <CinematicControls />
      <DropOverlay />
      <Toasts />
      {!webgl && phase === 'experience' && (
        <div className="hint" style={{ top: '40%' }}>
          Your browser can't draw the 3D world, but music and memories still work.
        </div>
      )}
    </div>
  )
}
