import { motion } from 'framer-motion'
import { getMood } from '../lib/moods'
import { SCENES } from '../scene/scenes/catalog'
import { useApp } from '../store/useApp'
import { useIdle } from './hooks'
import { IconFilm, IconMusic, IconPhotos, IconSettings, IconWorlds } from './Icons'

export default function Dock() {
  const panel = useApp((s) => s.panel)
  const openPanel = useApp((s) => s.openPanel)
  const mood = useApp((s) => s.mood)
  const idle = useIdle(5000)

  const items = [
    // the world picker only appears when there is more than one world
    ...(SCENES.length > 1 ? [{ id: 'worlds', label: 'Worlds', icon: <IconWorlds /> }] : []),
    { id: 'memories', label: 'Memories', icon: <IconPhotos /> },
    { id: 'music', label: 'Music library', icon: <IconMusic /> },
    { id: 'mood', label: 'Mood', icon: <span className="dock__emoji">{getMood(mood).emoji}</span> },
    { id: 'settings', label: 'Settings', icon: <IconSettings /> },
  ]

  return (
    <motion.nav
      className={`dock glass ${idle && !panel ? 'is-idle' : ''}`}
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.6, duration: 1, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Controls"
    >
      {items.map((it) => (
        <button
          key={it.id}
          className={`dock__btn ${panel === it.id ? 'is-active' : ''}`}
          onClick={() => openPanel(it.id)}
          aria-label={it.label}
          aria-pressed={panel === it.id}
        >
          {it.icon}
          <span className="dock__tip">{it.label}</span>
        </button>
      ))}
      <span className="dock__sep" />
      <button className="dock__btn" onClick={() => useApp.getState().setCinematic(true)} aria-label="Cinematic mode">
        <IconFilm />
        <span className="dock__tip">Cinematic mode</span>
      </button>
    </motion.nav>
  )
}
