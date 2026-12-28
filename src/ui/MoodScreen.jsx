import { motion } from 'framer-motion'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { chooseMood } from './actions'
import MoodGrid from './MoodGrid'

export default function MoodScreen() {
  const mood = useApp((s) => s.mood)

  const pick = (id) => {
    useApp.getState().setPhase('experience')
    chooseMood(id)
  }
  const skip = () => {
    useApp.getState().setPhase('experience')
    if (useLibrary.getState().songs.length) chooseMood(useApp.getState().mood)
  }

  return (
    <motion.div
      className="mood-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.9 } }}
      transition={{ duration: 1.2 }}
    >
      <div className="mood-screen__inner">
        <motion.h2 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2 }}>
          How are you feeling today?
        </motion.h2>
        <motion.p className="lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4, duration: 1.2 }}>
          The night will choose the music to match.
        </motion.p>
        <MoodGrid active={mood} onPick={pick} />
        <motion.button className="skip" onClick={skip} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }}>
          Just let the night decide
        </motion.button>
      </div>
    </motion.div>
  )
}
