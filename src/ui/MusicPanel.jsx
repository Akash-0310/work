import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { formatTime } from '../lib/media'
import { getMood, MOODS } from '../lib/moods'
import { blobUrl } from '../lib/urlCache'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { usePlayer } from '../store/usePlayer'
import { chooseMood } from './actions'
import { IconPause, IconPlay, IconSearch } from './Icons'
import { Panel, Section } from './Panel'

function SongRow({ song, current, playing }) {
  const art = song.art ? blobUrl(`art:${song.id}`, song.art) : song.cover || null
  const play = () => {
    const player = usePlayer.getState()
    current ? player.toggle() : player.playSong(song.id)
  }
  return (
    <motion.li
      layout
      className={`song is-clickable ${current ? 'is-current' : ''}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.3 }}
      role="button"
      tabIndex={0}
      onClick={play}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          play()
        }
      }}
      aria-label={current && playing ? `Pause ${song.title}` : `Play ${song.title}`}
    >
      <span className="art">
        {art ? <img src={art} alt="" loading="lazy" /> : <span style={{ fontSize: 18 }}>♪</span>}
        <span className="art__play">{current && playing ? <IconPause size={16} /> : <IconPlay size={16} />}</span>
      </span>
      <div className="song__main">
        <div className="song__title" title={song.title}>
          {song.title}
        </div>
        <div className="song__meta">
          {[song.artist || 'Unknown artist', song.duration ? formatTime(song.duration) : null].filter(Boolean).join(' · ')}
        </div>
        {song.moods.length > 0 && (
          <div className="song__moods">
            {song.moods.map((m) => (
              <span key={m} className="chip xs is-active" style={{ '--c': getMood(m).color }}>
                {getMood(m).emoji} {getMood(m).label}
              </span>
            ))}
          </div>
        )}
      </div>
    </motion.li>
  )
}
export default function MusicPanel() {
  const songs = useLibrary((s) => s.songs)

  const currentId = usePlayer((s) => s.currentId)
  const playing = usePlayer((s) => s.playing)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')


  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return songs.filter((s) => {
      if (filter === 'untagged' && s.moods.length) return false
      if (filter !== 'all' && filter !== 'untagged' && !s.moods.includes(filter)) return false
      if (!needle) return true
      return `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(needle)
    })
  }, [songs, filter, q])

  const counts = useMemo(() => {
    const c = { all: songs.length, untagged: songs.filter((s) => !s.moods.length).length }
    for (const m of MOODS) c[m.id] = songs.filter((s) => s.moods.includes(m.id)).length
    return c
  }, [songs])

  return (
    <Panel title="Music" sub="songs chosen just for you">

      {songs.length > 0 && (
        <Section
          label="Browse"
          aside={
            filter !== 'all' && filter !== 'untagged' && counts[filter] > 0 ? (
              <button className="chip xs is-active" onClick={() => chooseMood(filter)}>
                ▶ play {getMood(filter).label.toLowerCase()}
              </button>
            ) : null
          }
        >
          <div className="search">
            <IconSearch size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or artist" aria-label="Search songs" />
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            <button className={`chip ${filter === 'all' ? 'is-active' : ''}`} onClick={() => setFilter('all')}>
              All
            </button>
            {MOODS.filter((m) => counts[m.id]).map((m) => (
              <button
                key={m.id}
                className={`chip ${filter === m.id ? 'is-active' : ''}`}
                style={{ '--c': m.color }}
                onClick={() => setFilter(m.id)}
              >
                {m.emoji} {m.label}
              </button>
            ))}
            {counts.untagged > 0 && (
              <button className={`chip ${filter === 'untagged' ? 'is-active' : ''}`} onClick={() => setFilter('untagged')}>
                untagged
              </button>
            )}
          </div>
        </Section>
      )}

      <Section label="Songs">
        {songs.length === 0 ? (
          <div className="empty">The songs haven't been added yet. They'll be here soon ♪</div>
        ) : visible.length === 0 ? (
          <div className="empty">Nothing matches that.</div>
        ) : (
          <ul className="songs">
            <AnimatePresence initial={false}>
              {visible.map((s) => (
                <SongRow
                  key={s.id}
                  song={s}
                  current={s.id === currentId}
                  playing={playing}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Section>
    </Panel>
  )
}
