import { motion } from 'framer-motion'
import { useState } from 'react'
import { setAmbient } from '../audio/ambient'
import { initAudio, setMusicVolume } from '../audio/engine'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { chooseMood } from './actions'

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 1.6 } } }

export default function Intro({ ready }) {
  const [busy, setBusy] = useState(false)

  const enter = async () => {
    if (busy) return
    setBusy(true)
    // this click is the user gesture that unlocks audio playback
    await initAudio()
    const app = useApp.getState()
    setMusicVolume(app.settings.musicVolume)
    if (app.settings.ambient) setAmbient(app.settings.ambient, app.settings.ambientVolume)
    if (app.settings.askMood) app.setPhase('mood')
    else {
      app.setPhase('experience')
      if (useLibrary.getState().songs.length) chooseMood(app.mood)
    }
  }

  return (
    <motion.div className="intro" {...fade} transition={{ duration: 1.2 }}>
      <div className="intro__inner">
        <motion.div
          className="intro__eyebrow"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 1.4 }}
        >
          a little universe, made for you
        </motion.div>
        <motion.h1
          className="intro__title"
          initial={{ opacity: 0, y: 24, filter: 'blur(12px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ delay: 0.6, duration: 2, ease: [0.22, 1, 0.36, 1] }}
        >
          Moonlit Rose
        </motion.h1>
        <motion.button
          className="enter"
          onClick={enter}
          disabled={!ready || busy}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: ready ? 1 : 0.4, scale: 1 }}
          transition={{ delay: 1.8, duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          aria-label="Enter the experience"
        >
          <span className="enter__ring" />
          <span className="enter__ring" />
          <span className="enter__core" />
          <span className="enter__label">{ready ? 'Enter' : '···'}</span>
        </motion.button>
        <motion.div className="intro__hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}>
          {!ready && (
            <>
              <span className="loader-dot" /> gathering moonlight…
            </>
          )}
        </motion.div>
      </div>
    </motion.div>
  )
}
