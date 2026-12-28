import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { activeEl, el, fadeMusic, initAudio, setMusicVolume } from '../audio/engine'
import { getMood } from '../lib/moods'
import { isSiteId } from '../lib/siteMusic'
import { blobUrl, revokeUrl } from '../lib/urlCache'
import { useLibrary } from './useLibrary'

/**
 * Mood-aware playlist resolution:
 *   1. songs tagged with the mood
 *   2. songs tagged with a related mood (e.g. Lonely → Sad, Nostalgic, Peaceful)
 *   3. songs with no mood at all
 *   4. the whole library
 */
export function resolvePlaylist(moodId) {
  const songs = useLibrary.getState().songs
  if (!songs.length) return { ids: [], source: 'empty' }
  if (moodId) {
    const exact = songs.filter((s) => s.moods.includes(moodId))
    if (exact.length) return { ids: exact.map((s) => s.id), source: 'mood' }
    const related = getMood(moodId).related
    for (const r of related) {
      const rel = songs.filter((s) => s.moods.includes(r))
      if (rel.length) return { ids: rel.map((s) => s.id), source: 'related', via: r }
    }
    const untagged = songs.filter((s) => !s.moods.length)
    if (untagged.length) return { ids: untagged.map((s) => s.id), source: 'untagged' }
  }
  return { ids: songs.map((s) => s.id), source: moodId ? 'all' : 'library' }
}

/** Title/artist/art for any playable id. */
export function trackMeta(id) {
  if (id == null) return null
  const s = useLibrary.getState().songs.find((x) => x.id === id)
  return s ? { ...s, remote: false, artUrl: s.art ? blobUrl(`art:${s.id}`, s.art) : s.cover || null } : null
}

let loadToken = 0

export const usePlayer = create(
  persist(
    (set, get) => ({
      currentId: null,
      playing: false,
      loading: false,
      shuffle: true,
      repeat: 'all', // off | all | one
      queueMood: null,
      queueSource: null, // mood | related | untagged | all | library | empty
      queue: [], // song ids in play order
      history: [], // ids already played in this queue (for shuffle + prev)
      time: 0,
      duration: 0,
      error: null,

      /** Start playing something suitable for a mood (or the whole playlist when null). */
      async playMood(moodId, { force = true } = {}) {
        const { ids, source, via } = resolvePlaylist(moodId)
        set({ queueMood: moodId, queueSource: source, queue: ids, history: [], error: null })
        if (!ids.length) {
          if (force) await get().stop()
          return { source, via }
        }
        const { shuffle } = get()
        const first = shuffle ? ids[Math.floor(Math.random() * ids.length)] : ids[0]
        await get().load(first, true)
        return { source, via }
      },

      /** Rebuild the queue when the library changes, without interrupting the song. */
      refreshQueue() {
        const { ids, source } = resolvePlaylist(get().queueMood)
        set({ queue: ids, queueSource: source })
      },

      async playSong(id) {
        const { queue } = get()
        if (!queue.includes(id)) {
          // playing from the library outside the mood queue: play through the whole library
          const all = useLibrary.getState().songs.map((s) => s.id)
          set({ queue: all, queueSource: 'library', queueMood: null, history: [] })
        }
        await get().load(id, true)
      },

      async load(id, autoplay = true) {
        const token = ++loadToken
        const prevId = get().currentId
        set({ loading: true, error: null })
        await initAudio()
        if (!activeEl().paused) await fadeMusic(0, 0.45)
        if (token !== loadToken) return

        let src
        if (isSiteId(id)) {
          // built into the website: stream it straight from the site
          const song = useLibrary.getState().songs.find((s) => s.id === id)
          if (!song) {
            set({ loading: false, error: 'That song is no longer on the site.' })
            return get().next()
          }
          src = song.src
        } else {
          const blob = await useLibrary.getState().getSongBlob(id)
          if (token !== loadToken) return
          if (!blob) {
            set({ loading: false, error: 'That song is no longer in your library.' })
            return get().next()
          }
          src = blobUrl(`song:${id}`, blob)
        }

        const out = el
        out.src = src
        if (typeof prevId === 'number' && prevId !== id) revokeUrl(`song:${prevId}`)
        set((s) => ({
          currentId: id,
          time: 0,
          duration: 0,
          history: [...s.history.filter((h) => h !== id), id].slice(-200),
        }))
        if (autoplay) {
          try {
            await out.play()
            fadeMusic(1, 0.9)
            set({ playing: true, loading: false })
          } catch (e) {
            if (token !== loadToken) return
            console.warn(e)
            set({ playing: false, loading: false, error: 'Tap play to start the music.' })
          }
        } else set({ loading: false })
      },

      async toggle() {
        await initAudio()
        const { currentId, queue } = get()
        if (currentId == null) {
          if (!queue.length) return get().playMood(get().queueMood)
          return get().load(queue[0], true)
        }
        const a = activeEl()
        if (a.paused) {
          try {
            await a.play()
            fadeMusic(1, 0.5)
            set({ playing: true })
          } catch {
            set({ playing: false })
          }
        } else {
          await fadeMusic(0, 0.3)
          a.pause()
          set({ playing: false })
        }
      },

      async stop() {
        el.pause()
        el.removeAttribute('src')
        el.load()
        const id = get().currentId
        if (typeof id === 'number') revokeUrl(`song:${id}`)
        set({ playing: false, currentId: null, time: 0, duration: 0 })
      },

      pickNext() {
        const { queue, currentId, shuffle, repeat, history } = get()
        if (!queue.length) return null
        if (shuffle) {
          let pool = queue.filter((id) => !history.includes(id))
          if (!pool.length) {
            if (repeat === 'off') return null
            set({ history: currentId != null ? [currentId] : [] })
            pool = queue.filter((id) => id !== currentId)
            if (!pool.length) pool = queue
          }
          return pool[Math.floor(Math.random() * pool.length)]
        }
        const i = queue.indexOf(currentId)
        if (i + 1 < queue.length) return queue[i + 1]
        return repeat === 'off' ? null : queue[0]
      },

      async next() {
        const id = get().pickNext()
        if (id == null) return get().stop()
        return get().load(id, true)
      },

      async prev() {
        const a = activeEl()
        if (a.currentTime > 4) {
          a.currentTime = 0
          return
        }
        const { history, currentId, queue, shuffle } = get()
        const idx = history.lastIndexOf(currentId)
        let target = idx > 0 ? history[idx - 1] : null
        if (target == null && !shuffle && queue.length) {
          const i = queue.indexOf(currentId)
          target = queue[(i - 1 + queue.length) % queue.length]
        }
        if (target == null) {
          a.currentTime = 0
          return
        }
        set({ history: history.slice(0, Math.max(0, idx - 1)) })
        return get().load(target, true)
      },

      onEnded() {
        if (get().repeat === 'one') {
          const a = activeEl()
          a.currentTime = 0
          a.play().catch(() => {})
          return
        }
        get().next()
      },

      seek(t) {
        if (Number.isFinite(t)) activeEl().currentTime = t
      },
      setShuffle: (shuffle) => set({ shuffle }),
      cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),
      setVolume: (v) => setMusicVolume(v),
    }),
    {
      name: 'moonlit-rose:player',
      partialize: (s) => ({ shuffle: s.shuffle, repeat: s.repeat }),
    },
  ),
)

// Wire the audio element to the store once.
let errorStreak = 0
for (const a of [el]) {
  if (!a) continue
  const live = (fn) => (e) => {
    if (a === activeEl()) fn(e)
  }
  a.addEventListener('timeupdate', live(() => usePlayer.setState({ time: a.currentTime })))
  a.addEventListener('durationchange', live(() => usePlayer.setState({ duration: a.duration || 0 })))
  a.addEventListener('ended', live(() => usePlayer.getState().onEnded()))
  a.addEventListener('play', live(() => usePlayer.setState({ playing: true })))
  a.addEventListener('pause', live(() => usePlayer.setState({ playing: false })))
  a.addEventListener('playing', live(() => (errorStreak = 0)))
  a.addEventListener(
    'error',
    live(() => {
      if (!a.getAttribute('src')) return
      errorStreak++
      const { queue } = usePlayer.getState()
      if (errorStreak >= Math.max(1, Math.min(queue.length, 5))) {
        usePlayer.setState({ playing: false, loading: false, error: 'None of these songs could be played right now.' })
        errorStreak = 0
        return
      }
      usePlayer.setState({ playing: false, loading: false, error: "This song couldn't be played, so skipping it." })
      setTimeout(() => usePlayer.getState().next(), 1200)
    }),
  )
}
