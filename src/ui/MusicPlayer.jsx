import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { formatTime } from '../lib/media'
import { getMood } from '../lib/moods'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { trackMeta, usePlayer } from '../store/usePlayer'
import { useIdle, useMediaQuery } from './hooks'
import {
  IconCollapse,
  IconMute,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconRepeat,
  IconShuffle,
  IconVolume,
} from './Icons'
import { Range } from './Panel'

export default function MusicPlayer() {
  const p = usePlayer()
  const songs = useLibrary((s) => s.songs)
  const mood = useApp((s) => s.mood)
  const volume = useApp((s) => s.settings.musicVolume)
  const mobile = useMediaQuery('(max-width: 760px)')
  const [expanded, setExpanded] = useState(!mobile)
  const [seeking, setSeeking] = useState(null)
  const idle = useIdle(6000)
  useEffect(() => setExpanded(!mobile), [mobile])

  const song = trackMeta(p.currentId)
  const art = song?.artUrl || null
  const m = getMood(mood)
  const duration = p.duration || song?.duration || 0
  const time = seeking ?? p.time

  // media session: lock-screen / hardware key controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !song) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist || 'Moonlit Rose',
      album: song.album || m.label,
      artwork: art ? [{ src: art, sizes: '512x512' }] : [],
    })
    const st = usePlayer.getState()
    navigator.mediaSession.setActionHandler('play', () => st.toggle())
    navigator.mediaSession.setActionHandler('pause', () => st.toggle())
    navigator.mediaSession.setActionHandler('nexttrack', () => st.next())
    navigator.mediaSession.setActionHandler('previoustrack', () => st.prev())
  }, [song, art, m.label])

  const openLibrary = () => useApp.getState().openPanel('music')
  const progress = duration ? Math.min(1, time / duration) : 0

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!expanded ? (
        <MusicDisc
          key="disc"
          art={art}
          playing={p.playing}
          loading={p.loading}
          progress={progress}
          idle={idle}
          title={song ? `${song.title}${song.artist ? ' · ' + song.artist : ''}` : 'Music'}
          onOpen={() => setExpanded(true)}
        />
      ) : (
    <motion.div
      key="player"
      className={`player glass ${p.playing ? 'is-playing' : ''} ${idle ? 'is-idle' : ''}`}
      initial={{ opacity: 0, scale: 0.6, x: -40, y: 40 }}
      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, scale: 0.6, x: -40, y: 40 }}
      style={{ transformOrigin: 'left bottom' }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Music player"
    >
      {!songs.length && p.currentId == null ? (
        <div className="player__top">
          <div className="player__art spin" />
          <div className="player__info">
            <div className="player__empty">The night is quiet.</div>
          </div>
          <button className="icon-btn sm" onClick={() => setExpanded(false)} aria-label="Minimize player" title="Minimize">
            <IconCollapse size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="player__top">
            <button className={`player__art ${art ? '' : 'spin'}`} onClick={openLibrary} aria-label="Open music library">
              {art && <img src={art} alt="" />}
            </button>
            <div className="player__info">
              <motion.div
                  key={song?.id ?? 'none'}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                >
                  <div className="player__title">{song ? song.title : 'Ready when you are'}</div>
                  <div className="player__artist">
                    {song ? song.artist || 'Unknown artist' : 'songs chosen just for you'}
                  </div>
                </motion.div>
              <button className="mood-pill" onClick={() => useApp.getState().openPanel('mood')} aria-label="Change mood">
                {m.emoji} {m.label}
              </button>
            </div>
            <button className="icon-btn sm" onClick={() => setExpanded(false)} aria-label="Minimize player" title="Minimize">
              <IconCollapse size={16} />
            </button>
          </div>

          {(
            <>
              <div className="progress">
                <span>{formatTime(time)}</span>
                <Range
                  value={duration ? Math.min(time, duration) : 0}
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  label="Seek"
                  onChange={(v) => setSeeking(v)}
                />
                <span>{formatTime(duration)}</span>
              </div>
              <SeekCommit seeking={seeking} onDone={() => setSeeking(null)} />
              <div className="player__controls">
                <button className={`icon-btn sm ${p.shuffle ? 'is-on' : ''}`} onClick={() => p.setShuffle(!p.shuffle)} aria-label="Shuffle" aria-pressed={p.shuffle}>
                  <IconShuffle size={17} />
                </button>
                <button className="icon-btn" onClick={() => p.prev()} aria-label="Previous song">
                  <IconPrev size={18} />
                </button>
                <button className="play-btn" onClick={() => p.toggle()} aria-label={p.playing ? 'Pause' : 'Play'}>
                  {p.loading ? <span className="spinner" style={{ borderTopColor: '#1a0b22' }} /> : p.playing ? <IconPause /> : <IconPlay />}
                </button>
                <button className="icon-btn" onClick={() => p.next()} aria-label="Next song">
                  <IconNext size={18} />
                </button>
                <button
                  className={`icon-btn sm ${p.repeat !== 'off' ? 'is-on' : ''}`}
                  onClick={() => p.cycleRepeat()}
                  aria-label={`Repeat: ${p.repeat}`}
                  title={`Repeat: ${p.repeat}`}
                  style={{ position: 'relative' }}
                >
                  <IconRepeat size={17} />
                  {p.repeat === 'one' && <span style={{ position: 'absolute', fontSize: 9, fontWeight: 700, top: 4, right: 4 }}>1</span>}
                </button>
              </div>
              <div className="player__extra">
                <button
                  className="icon-btn sm"
                  onClick={() => useApp.getState().updateSettings({ musicVolume: volume > 0 ? 0 : 0.8 })}
                  aria-label={volume > 0 ? 'Mute' : 'Unmute'}
                >
                  {volume > 0 ? <IconVolume size={16} /> : <IconMute size={16} />}
                </button>
                <Range value={volume} onChange={(v) => useApp.getState().updateSettings({ musicVolume: v })} label="Volume" />
                <span className="eq" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </>
          )}
          {p.error && <div className="row__hint" style={{ marginTop: 6, color: '#ffc2cf' }}>{p.error}</div>}
        </>
      )}
    </motion.div>
      )}
    </AnimatePresence>
  )
}

/** The minimized player: a floating record with the cover art, spinning while music plays. */
function MusicDisc({ art, playing, loading, progress, idle, title, onOpen }) {
  const R = 30
  const C = 2 * Math.PI * R
  return (
    <motion.button
      className={`player-disc ${playing ? 'is-playing' : ''} ${idle ? 'is-idle' : ''}`}
      onClick={onOpen}
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      aria-label={`Open music player: ${title}`}
      title={title}
    >
      <svg className="player-disc__ring" viewBox="0 0 64 64" aria-hidden>
        <circle cx="32" cy="32" r={R} className="track" />
        <circle cx="32" cy="32" r={R} className="fill" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} />
      </svg>
      <span className="player-disc__record">{art ? <img src={art} alt="" draggable={false} /> : null}</span>
      <span className="player-disc__hole" />
      {loading && <span className="spinner player-disc__spinner" />}
      {!playing && !loading && (
        <span className="player-disc__paused">
          <IconPlay size={14} />
        </span>
      )}
    </motion.button>
  )
}

/** Commit a seek on pointer release so dragging the slider feels smooth. */
function SeekCommit({ seeking, onDone }) {
  useEffect(() => {
    if (seeking == null) return
    const commit = () => {
      usePlayer.getState().seek(seeking)
      onDone()
    }
    window.addEventListener('pointerup', commit, { once: true })
    window.addEventListener('keyup', commit, { once: true })
    return () => {
      window.removeEventListener('pointerup', commit)
      window.removeEventListener('keyup', commit)
    }
  }, [seeking, onDone])
  return null
}
