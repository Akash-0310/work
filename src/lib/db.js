import Dexie from 'dexie'

// All media lives in the browser's IndexedDB — no backend required.
export const db = new Dexie('moonlit-rose')

db.version(1).stores({
  // blob: original image, thumb: downscaled image for the 3D scene
  photos: '++id, createdAt',
  // blob: audio file, art: artwork blob (optional), moods: string[]
  songs: '++id, createdAt, *moods',
})

// Ask the browser not to evict our data under storage pressure.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    /* not supported — fine */
  }
}

export function isQuotaError(err) {
  return (
    err?.name === 'QuotaExceededError' ||
    err?.inner?.name === 'QuotaExceededError' ||
    /quota/i.test(err?.message || '')
  )
}
