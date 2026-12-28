import { motion } from 'framer-motion'
import { MOODS } from '../lib/moods'
import { useLibrary } from '../store/useLibrary'

export default function MoodGrid({ active, onPick, compact = false, showCounts = false, animate = true }) {
  const songs = useLibrary((s) => s.songs)
  return (
    <div className={`mood-grid ${compact ? 'compact' : ''}`} role="list">
      {MOODS.map((m, i) => {
        const count = showCounts ? songs.filter((s) => s.moods.includes(m.id)).length : 0
        return (
          <motion.button
            key={m.id}
            role="listitem"
            className={`mood-card ${m.wide ? 'is-wide' : ''} ${active === m.id ? 'is-active' : ''}`}
            style={{ '--c': m.color, '--g': m.glow }}
            onClick={() => onPick(m.id)}
            initial={animate ? { opacity: 0, y: 24, scale: 0.94 } : false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: animate ? 0.15 + i * 0.06 : 0, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.96 }}
            aria-pressed={active === m.id}
          >
            {showCounts && <span className="mood-card__count">{count ? `${count} ♪` : ''}</span>}
            <span className="mood-card__emoji">{m.emoji}</span>
            {m.wide ? (
              <span className="mood-card__text">
                <span className="mood-card__label">{m.label}</span>
                <span className="mood-card__line">{m.line}</span>
              </span>
            ) : (
              <>
                <span className="mood-card__label">{m.label}</span>
                <span className="mood-card__line">{m.line}</span>
              </>
            )}
          </motion.button>
        )
      })}
    </div>
  )
}
