// Photos that ship with the website (built by `npm run photos` into public/photos/).
import { blobUrl } from './urlCache'

export const isSitePhoto = (p) => !!p?.builtin

/** Small image for cards, thumbnails and textures. */
export const photoThumbUrl = (p) => (p.builtin ? p.src : blobUrl(`thumb:${p.id}`, p.thumb))

/** The built-in photos, or [] when the site has none. */
export async function loadSitePhotos() {
  try {
    const res = await fetch('/photos/manifest.json', { cache: 'no-cache' })
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return []
    const data = await res.json()
    return (data.photos || []).map((p, i) => ({
      id: p.id,
      builtin: true,
      name: p.name,
      src: p.src,
      width: p.width,
      height: p.height,
      createdAt: i,
    }))
  } catch {
    return []
  }
}
