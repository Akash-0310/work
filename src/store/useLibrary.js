import { create } from 'zustand'
import { db, isQuotaError, requestPersistence } from '../lib/db'
import { isAudioFile, isImageFile, makeThumbnail, readDuration, readTags } from '../lib/media'
import { isSiteId, loadSiteTracks, saveSiteMoods } from '../lib/siteMusic'
import { loadSitePhotos } from '../lib/sitePhotos'
import { revokeUrl } from '../lib/urlCache'

export const MAX_IMAGE_BYTES = 40 * 1024 * 1024
export const MAX_AUDIO_BYTES = 200 * 1024 * 1024

// Photos keep their (small) thumbnail blobs in memory; originals are read lazily.
// Songs keep only metadata + artwork; audio blobs are read from IndexedDB on play.
export const useLibrary = create((set, get) => ({
  loaded: false,
  photos: [], // { id, name, thumb, width, height, createdAt }
  songs: [], // { id, title, artist, album, art, moods, duration, name, createdAt } + built-in: { builtin, src, cover }
  busy: { photos: 0, songs: 0 }, // files currently processing

  async load() {
    const site = loadSiteTracks() // in parallel with IndexedDB
    const sitePhotos = loadSitePhotos()
    try {
      const photos = []
      await db.photos.orderBy('createdAt').each((p) => {
        const { blob, ...meta } = p
        photos.push(meta)
      })
      const songs = []
      await db.songs.orderBy('createdAt').each((s) => {
        const { blob, ...meta } = s
        songs.push(meta)
      })
      set({ photos: [...(await sitePhotos), ...photos], songs: [...(await site), ...songs], loaded: true })
    } catch (e) {
      console.error(e)
      set({ photos: await sitePhotos, songs: await site, loaded: true })
      throw new Error('Your browser blocked local storage — memories cannot be saved in this mode.')
    }
  },

  /** Returns { added, rejected: [{name, reason}] } */
  async addPhotos(files) {
    const list = [...files]
    const rejected = []
    let added = 0
    requestPersistence()
    set((s) => ({ busy: { ...s.busy, photos: s.busy.photos + list.length } }))
    for (const file of list) {
      try {
        if (!isImageFile(file)) {
          rejected.push({ name: file.name, reason: 'not a JPG, PNG or WEBP image' })
          continue
        }
        if (file.size > MAX_IMAGE_BYTES) {
          rejected.push({ name: file.name, reason: 'larger than 40 MB' })
          continue
        }
        const { thumb, width, height } = await makeThumbnail(file)
        const rec = { name: file.name, blob: file, thumb, width, height, createdAt: Date.now() + added }
        const id = await db.photos.add(rec)
        const { blob, ...meta } = rec
        set((s) => ({ photos: [...s.photos, { ...meta, id }] }))
        added++
      } catch (e) {
        if (isQuotaError(e)) {
          rejected.push({ name: file.name, reason: 'browser storage is full' })
          break
        }
        rejected.push({ name: file.name, reason: 'the image could not be read' })
      } finally {
        set((s) => ({ busy: { ...s.busy, photos: Math.max(0, s.busy.photos - 1) } }))
      }
    }
    set((s) => ({ busy: { ...s.busy, photos: 0 } }))
    return { added, rejected }
  },

  async getPhotoBlob(id) {
    if (typeof id !== 'number') return null // built-in photos load from their URL
    const rec = await db.photos.get(id)
    return rec?.blob || null
  },

  async removePhoto(id) {
    if (typeof id !== 'number') return // part of the website
    await db.photos.delete(id)
    revokeUrl(`photo:${id}`)
    revokeUrl(`thumb:${id}`)
    set((s) => ({ photos: s.photos.filter((p) => p.id !== id) }))
  },

  async addSongs(files, moods = []) {
    const list = [...files]
    const rejected = []
    let added = 0
    requestPersistence()
    set((s) => ({ busy: { ...s.busy, songs: s.busy.songs + list.length } }))
    for (const file of list) {
      try {
        if (!isAudioFile(file)) {
          rejected.push({ name: file.name, reason: 'not a playable audio format' })
          continue
        }
        if (file.size > MAX_AUDIO_BYTES) {
          rejected.push({ name: file.name, reason: 'larger than 200 MB' })
          continue
        }
        const [tags, duration] = await Promise.all([readTags(file), readDuration(file)])
        const rec = {
          name: file.name,
          blob: file,
          title: tags.title,
          artist: tags.artist,
          album: tags.album,
          art: tags.art,
          moods: [...moods],
          duration,
          createdAt: Date.now() + added,
        }
        const id = await db.songs.add(rec)
        const { blob, ...meta } = rec
        set((s) => ({ songs: [...s.songs, { ...meta, id }] }))
        added++
      } catch (e) {
        if (isQuotaError(e)) {
          rejected.push({ name: file.name, reason: 'browser storage is full' })
          break
        }
        rejected.push({ name: file.name, reason: 'the file could not be read' })
      } finally {
        set((s) => ({ busy: { ...s.busy, songs: Math.max(0, s.busy.songs - 1) } }))
      }
    }
    set((s) => ({ busy: { ...s.busy, songs: 0 } }))
    return { added, rejected }
  },

  async getSongBlob(id) {
    const rec = await db.songs.get(id)
    return rec?.blob || null
  },

  async removeSong(id) {
    if (isSiteId(id)) return // part of the website
    await db.songs.delete(id)
    revokeUrl(`song:${id}`)
    revokeUrl(`art:${id}`)
    set((s) => ({ songs: s.songs.filter((x) => x.id !== id) }))
  },

  async setSongMoods(id, moods) {
    if (isSiteId(id)) saveSiteMoods(id, moods)
    else await db.songs.update(id, { moods })
    set((s) => ({ songs: s.songs.map((x) => (x.id === id ? { ...x, moods } : x)) }))
  },

  async toggleSongMood(id, mood) {
    const song = get().songs.find((x) => x.id === id)
    if (!song) return
    const moods = song.moods.includes(mood) ? song.moods.filter((m) => m !== mood) : [...song.moods, mood]
    return get().setSongMoods(id, moods)
  },
}))

/** Split a mixed drop into images and audio, routing each to its library. */
export async function addAnyFiles(files, moodsForSongs = []) {
  const list = [...files]
  const images = list.filter(isImageFile)
  const audio = list.filter((f) => !isImageFile(f) && (f.type.startsWith('audio/') || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(f.name)))
  const other = list.filter((f) => !images.includes(f) && !audio.includes(f))
  const lib = useLibrary.getState()
  const [p, s] = await Promise.all([
    images.length ? lib.addPhotos(images) : { added: 0, rejected: [] },
    audio.length ? lib.addSongs(audio, moodsForSongs) : { added: 0, rejected: [] },
  ])
  return {
    photos: p.added,
    songs: s.added,
    rejected: [...p.rejected, ...s.rejected, ...other.map((f) => ({ name: f.name, reason: 'unsupported file type' }))],
  }
}
