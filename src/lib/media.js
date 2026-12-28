// File validation, image thumbnailing, audio duration and ID3 tag parsing.

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i
const IMAGE_MIME = /^image\/(jpeg|jpg|png|webp)$/i
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm)$/i

export const ACCEPT_IMAGES = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
export const ACCEPT_AUDIO = 'audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus'

export const isImageFile = (f) => IMAGE_MIME.test(f.type) || (!f.type && IMAGE_EXT.test(f.name)) || IMAGE_EXT.test(f.name)

export function isAudioFile(f) {
  if (!(f.type?.startsWith('audio/') || AUDIO_EXT.test(f.name))) return false
  // Make sure this browser can actually decode it.
  const probe = document.createElement('audio')
  const type = f.type || guessAudioMime(f.name)
  return !type || probe.canPlayType(type) !== ''
}

function guessAudioMime(name) {
  const ext = name.split('.').pop().toLowerCase()
  return (
    { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/ogg; codecs=opus', weba: 'audio/webm', webm: 'audio/webm' }[ext] || ''
  )
}

/** Decode an image, verify it, and produce a downscaled thumbnail (for GPU textures). */
export async function makeThumbnail(file, max = 1024) {
  const bitmap = await loadBitmap(file)
  const { width, height } = bitmap
  const scale = Math.min(1, max / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  const thumb = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.86))
  canvas.width = canvas.height = 0
  return { thumb: thumb || file, width, height }
}

async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Read duration without decoding the whole file. Resolves 0 on failure. */
export function readDuration(blob, timeout = 6000) {
  return new Promise((resolve) => {
    const a = document.createElement('audio')
    const url = URL.createObjectURL(blob)
    let done = false
    const finish = (d) => {
      if (done) return
      done = true
      a.removeAttribute('src')
      a.load()
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(d) ? d : 0)
    }
    a.preload = 'metadata'
    a.onloadedmetadata = () => finish(a.duration)
    a.onerror = () => finish(0)
    setTimeout(() => finish(0), timeout)
    a.src = url
  })
}

/** Parse title / artist / album / artwork from ID3v2 tags (MP3). */
export async function readTags(file) {
  const fallback = titleFromFilename(file.name)
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer())
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return fallback // "ID3"
    const version = head[3]
    const flags = head[5]
    const size = syncsafe(head, 6)
    const buf = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer())
    let p = 0
    if (flags & 0x40) {
      // extended header
      p += version === 4 ? syncsafe(buf, 0) : u32(buf, 0) + 4
    }
    const out = {}
    while (p + 10 < buf.length) {
      const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3])
      if (!/^[A-Z0-9]{4}$/.test(id)) break
      const fsize = version === 4 ? syncsafe(buf, p + 4) : u32(buf, p + 4)
      const data = buf.subarray(p + 10, p + 10 + fsize)
      p += 10 + fsize
      if (fsize <= 0) break
      if (id === 'TIT2') out.title = decodeText(data)
      else if (id === 'TPE1') out.artist = decodeText(data)
      else if (id === 'TALB') out.album = decodeText(data)
      else if (id === 'APIC' && !out.art) out.art = decodePicture(data)
    }
    return {
      title: out.title?.trim() || fallback.title,
      artist: out.artist?.trim() || fallback.artist,
      album: out.album?.trim() || '',
      art: out.art || null,
    }
  } catch {
    return fallback
  }
}

function titleFromFilename(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim()
  const parts = base.split(/\s+-\s+/)
  if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' - '), album: '', art: null }
  return { title: base, artist: '', album: '', art: null }
}

const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f)
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0

function decoderFor(enc) {
  return enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1'
}

function decodeText(data) {
  const enc = data[0]
  return new TextDecoder(decoderFor(enc)).decode(data.subarray(1)).replace(/\0+$/g, '').replace(/\0/g, ' / ')
}

function decodePicture(data) {
  const enc = data[0]
  let p = 1
  let mimeEnd = data.indexOf(0, p)
  const mime = new TextDecoder('latin1').decode(data.subarray(p, mimeEnd)) || 'image/jpeg'
  p = mimeEnd + 1 + 1 // skip null + picture type
  // description terminator: 1 null for latin1/utf8, 2 nulls for utf16
  if (enc === 1 || enc === 2) {
    while (p + 1 < data.length && !(data[p] === 0 && data[p + 1] === 0)) p += 2
    p += 2
  } else {
    while (p < data.length && data[p] !== 0) p++
    p += 1
  }
  const bytes = data.slice(p)
  if (bytes.length < 64) return null
  return new Blob([bytes], { type: mime.includes('/') ? mime : `image/${mime.toLowerCase()}` })
}

export function formatTime(s) {
  if (!Number.isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}
