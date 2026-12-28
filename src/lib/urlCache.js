// Central object-URL cache so every Blob gets exactly one URL, and each URL is
// revoked when its record is deleted (avoids leaking memory with large libraries).
const cache = new Map() // key -> { url, blob }

export function blobUrl(key, blob) {
  if (!blob) return null
  const hit = cache.get(key)
  if (hit && hit.blob === blob) return hit.url
  if (hit) URL.revokeObjectURL(hit.url)
  const url = URL.createObjectURL(blob)
  cache.set(key, { url, blob })
  return url
}

export function revokeUrl(key) {
  const hit = cache.get(key)
  if (hit) {
    URL.revokeObjectURL(hit.url)
    cache.delete(key)
  }
}

export function revokePrefix(prefix) {
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) revokeUrl(key)
}
