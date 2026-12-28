// Songs that ship with the website (built by `npm run music` into public/music/).
// They stream from the site itself, same-origin, so the visualizer reads them like uploads.
// Mood changes made in the app are remembered per browser.

const KEY = 'moonlit-rose:site-moods'

export const isSiteId = (id) => typeof id === 'string' && id.startsWith('site:')

function overrides() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

export function saveSiteMoods(id, moods) {
  const o = overrides()
  o[id] = moods
  try {
    localStorage.setItem(KEY, JSON.stringify(o))
  } catch {
    /* private mode: kept for this visit only */
  }
}

/** The built-in playlist, or [] when the site has none. */
export async function loadSiteTracks() {
  try {
    const res = await fetch('/music/manifest.json', { cache: 'no-cache' })
    // without a playlist, dev servers and SPA hosts answer with index.html
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return []
    const data = await res.json()
    const o = overrides()
    return (data.tracks || []).map((t, i) => ({
      id: t.id,
      builtin: true,
      name: t.title,
      title: t.title,
      artist: t.artist || '',
      album: t.album || '',
      moods: o[t.id] ?? t.moods ?? [],
      duration: t.duration || 0,
      src: t.src,
      cover: t.cover || null,
      art: null,
      createdAt: i,
    }))
  } catch {
    return []
  }
}
