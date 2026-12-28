import { getMood } from '../lib/moods'
import { getScene } from '../scene/scenes/catalog'
import { useApp } from '../store/useApp'
import { addAnyFiles, useLibrary } from '../store/useLibrary'
import { usePlayer } from '../store/usePlayer'

/** Select a mood and start a matching song, explaining any fallback. */
export async function chooseMood(id, { play = true } = {}) {
  const app = useApp.getState()
  app.setMood(id)
  if (!play) return
  const songs = useLibrary.getState().songs
  if (!songs.length) {
    usePlayer.setState({ queueMood: id })
    app.toast('The songs haven’t been added yet ♪')
    return
  }
  const res = await usePlayer.getState().playMood(id)
  const m = getMood(id)
  if (res.source === 'empty') app.toast('The songs haven’t been added yet ♪')
  else if (!id) app.toast('Playing from your whole library')
  else if (res.source === 'mood') app.toast(`${m.emoji}  Playing ${m.label.toLowerCase()} songs`)
  else if (res.source === 'related')
    app.toast(`No songs are tagged ${m.label} yet, so here's something ${getMood(res.via).label.toLowerCase()} ${getMood(res.via).emoji}`)
  else if (res.source === 'untagged') app.toast(`No songs are tagged ${m.label} yet, so playing your untagged songs`)
  else app.toast(`No songs are tagged ${m.label} yet, so playing from your whole library`)
}

export function startJourney() {
  const app = useApp.getState()
  if (!useLibrary.getState().photos.length) {
    app.toast('Add a few photos first, and the journey will be made of them ✨')
    app.openPanel('memories')
    return
  }
  app.closeGallery()
  app.setMemoryMode(true)
  app.setCinematic(true)
  const player = usePlayer.getState()
  if (!player.playing && useLibrary.getState().songs.length) {
    if (player.currentId) player.toggle()
    else player.playMood(app.mood)
  }
}

export function revealMemories(mode) {
  const app = useApp.getState()
  if (!useLibrary.getState().photos.length) {
    app.setEmptyMemories(true)
    return
  }
  // worlds without the moon show memories as the full-screen slideshow
  if (!getScene(app.settings.scene).memories3d) {
    app.openGallery('slideshow')
    return
  }
  if (mode) app.setGalleryMode(mode)
  app.pulseMoon()
  setTimeout(() => useApp.getState().openGallery(mode), 650)
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Handle a batch of dropped/selected files and report the outcome. */
export async function importFiles(files, { kind = 'any', moods } = {}) {
  const app = useApp.getState()
  const lib = useLibrary.getState()
  const tagMoods = moods ?? (app.mood ? [app.mood] : [])
  let res
  if (kind === 'photos') {
    const r = await lib.addPhotos(files)
    res = { photos: r.added, songs: 0, rejected: r.rejected }
  } else if (kind === 'songs') {
    const r = await lib.addSongs(files, tagMoods)
    res = { photos: 0, songs: r.added, rejected: r.rejected }
  } else res = await addAnyFiles(files, tagMoods)

  const parts = []
  if (res.photos) parts.push(plural(res.photos, 'memory'))
  if (res.songs) parts.push(plural(res.songs, 'song'))
  if (parts.length) app.toast(`Added ${parts.join(' and ')} ✨`)
  if (res.rejected.length) {
    const first = res.rejected[0]
    const more = res.rejected.length > 1 ? ` (+${res.rejected.length - 1} more)` : ''
    app.toast(`Skipped “${first.name}”: ${first.reason}${more}`, 'error')
  }
  if (res.songs) usePlayer.getState().refreshQueue()
  return res
}
