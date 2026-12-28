#!/usr/bin/env node
// Turns the songs you downloaded into the built-in playlist that ships with the website.
//
//   A/music/  (next to the project) ← put your files here (this folder is NOT deployed)
//     romantic/                  ← folder name = mood
//     sad+lonely/                ← several moods: join them with +
//     any-song.mp3               ← no mood (plays in "let the night decide")
//
//   npm run music                → writes public/music/ (deployed with the site)
//     a/<title>-<hash>.mp3       optimised audio, content-hashed so browsers cache it forever
//     c/<hash>.jpg               cover art
//     manifest.json              the playlist the app reads at startup
//
// If ffmpeg is installed (or FFMPEG_PATH points at it) every song is re-encoded to a lean
// ~165 kbps VBR MP3 with its loudness evened out, so no song is suddenly louder than the
// next, and covers are shrunk to 400 px. Without ffmpeg the files are copied as they are.
// Runs are incremental: unchanged songs are skipped.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// where your downloads live: `npm run music -- <folder>`, else A/music (next to the project), else ./music
// `--out <dir>` writes somewhere else, e.g. straight into dist/music after `vite build`
// (npm run release does this, so the songs are stored once instead of in public/ and dist/)
const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
const OUT_ARG = outIdx >= 0 ? args.splice(outIdx, 2)[1] : null
const SRC = (() => {
  if (args[0]) return path.resolve(args[0])
  const outside = path.join(ROOT, '..', 'music')
  return fs.existsSync(outside) ? outside : path.join(ROOT, 'music')
})()
const OUT = OUT_ARG ? path.resolve(ROOT, OUT_ARG) : path.join(ROOT, 'public', 'music')
const OUT_AUDIO = path.join(OUT, 'a')
const OUT_COVER = path.join(OUT, 'c')
const MOODS = ['romantic', 'happy', 'sad', 'peaceful', 'nostalgic', 'lonely', 'energetic', 'dreamy', 'relaxed', 'bollywood', 'chatpate']
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp']

// ---------- ffmpeg ----------
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const hasFfmpeg = spawnSync(FFMPEG, ['-version'], { stdio: 'ignore' }).status === 0
const ffmpeg = (args) => spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' })

// ---------- ID3v2 (title / artist / album / cover) ----------
const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f)
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
const decoderFor = (enc) => (enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1')
// UTF-16 text says its byte order with a BOM: FE FF is big-endian (some taggers write it)
const decoderFor16 = (d) => (d[0] === 1 && d[1] === 0xfe && d[2] === 0xff ? 'utf-16be' : decoderFor(d[0]))
const decodeText = (d) => new TextDecoder(decoderFor16(d)).decode(d.subarray(1)).replace(/^\ufeff/, '').replace(/\0+$/g, '').replace(/\0/g, ' / ')

function decodePicture(data) {
  const enc = data[0]
  let p = 1
  const mimeEnd = data.indexOf(0, p)
  const mime = new TextDecoder('latin1').decode(data.subarray(p, mimeEnd)).toLowerCase() || 'image/jpeg'
  p = mimeEnd + 2
  if (enc === 1 || enc === 2) {
    while (p + 1 < data.length && !(data[p] === 0 && data[p + 1] === 0)) p += 2
    p += 2
  } else {
    while (p < data.length && data[p] !== 0) p++
    p += 1
  }
  const bytes = data.subarray(p)
  if (bytes.length < 64) return null
  return { bytes: Buffer.from(bytes), ext: mime.includes('png') ? '.png' : '.jpg' }
}

function readId3(buf) {
  if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'ID3') return { tags: {}, audioStart: 0 }
  const version = buf[3]
  const flags = buf[5]
  const size = syncsafe(buf, 6)
  const audioStart = 10 + size + (flags & 0x10 ? 10 : 0)
  const tag = buf.subarray(10, 10 + size)
  let p = flags & 0x40 ? (version === 4 ? syncsafe(tag, 0) : u32(tag, 0) + 4) : 0
  const tags = {}
  try {
    while (p + 10 < tag.length) {
      const id = tag.toString('latin1', p, p + 4)
      if (!/^[A-Z0-9]{4}$/.test(id)) break
      const fsize = version === 4 ? syncsafe(tag, p + 4) : u32(tag, p + 4)
      if (fsize <= 0) break
      const data = tag.subarray(p + 10, p + 10 + fsize)
      p += 10 + fsize
      if (id === 'TIT2') tags.title = decodeText(data).trim()
      else if (id === 'TPE1') tags.artist = decodeText(data).trim()
      else if (id === 'TALB') tags.album = decodeText(data).trim()
      else if (id === 'APIC' && !tags.picture) tags.picture = decodePicture(data)
    }
  } catch {
    /* damaged tag: keep what was read */
  }
  return { tags, audioStart }
}

// ---------- MP3 duration (Xing/Info/VBRI header, else constant-bitrate estimate) ----------
const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}
const RATES = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 2.5: [11025, 12000, 8000] }

function mp3Duration(buf, start) {
  let i = start
  const end = Math.min(buf.length - 4, start + 256 * 1024)
  for (; i < end; i++) if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) break
  if (i >= end) return 0
  const b1 = buf[i + 1]
  const b2 = buf[i + 2]
  const b3 = buf[i + 3]
  const ver = { 0: 2.5, 2: 2, 3: 1 }[(b1 >> 3) & 3]
  const layer = (b1 >> 1) & 3
  if (!ver || layer !== 1) return 0 // layer III only
  const kbps = BITRATES[ver === 1 ? 1 : 2][(b2 >> 4) & 15]
  const rate = RATES[ver][(b2 >> 2) & 3]
  if (!kbps || !rate) return 0
  const mono = (b3 >> 6) === 3
  const spf = ver === 1 ? 1152 : 576
  const side = ver === 1 ? (mono ? 17 : 32) : mono ? 9 : 17
  const x = i + 4 + side
  const xtag = buf.toString('latin1', x, x + 4)
  if ((xtag === 'Xing' || xtag === 'Info') && buf.readUInt32BE(x + 4) & 1) return (buf.readUInt32BE(x + 8) * spf) / rate
  if (buf.toString('latin1', i + 36, i + 40) === 'VBRI') return (buf.readUInt32BE(i + 36 + 14) * spf) / rate
  const tail = buf.toString('latin1', buf.length - 128, buf.length - 125) === 'TAG' ? 128 : 0
  return ((buf.length - i - tail) * 8) / (kbps * 1000)
}

// ---------- MP4 / M4A (title / artist / album / cover / duration) ----------
const MP4_CONTAINERS = new Set(['moov', 'udta', 'ilst', 'trak', 'mdia'])
function readMp4(buf) {
  const tags = {}
  let duration = 0
  const walk = (start, end, parent) => {
    let p = start
    while (p + 8 <= end) {
      let size = buf.readUInt32BE(p)
      const type = buf.toString('latin1', p + 4, p + 8)
      let head = 8
      if (size === 1) {
        size = Number(buf.readBigUInt64BE(p + 8))
        head = 16
      } else if (size === 0) size = end - p
      if (size < head || p + size > end) break
      const body = p + head
      if (type === 'meta') walk(body + 4, p + size, type) // full box: skip version/flags
      else if (MP4_CONTAINERS.has(type)) walk(body, p + size, type)
      else if (type === 'mvhd') {
        const v = buf[body]
        const scale = buf.readUInt32BE(body + (v === 1 ? 20 : 12))
        const len = v === 1 ? Number(buf.readBigUInt64BE(body + 24)) : buf.readUInt32BE(body + 16)
        if (scale) duration = len / scale
      } else if (parent === 'ilst') {
        // item → 'data' box: size(4) 'data'(4) type(4) locale(4) value
        const d = body
        if (buf.toString('latin1', d + 4, d + 8) === 'data') {
          const dsize = buf.readUInt32BE(d)
          const kind = buf.readUInt32BE(d + 8) & 0xffffff
          const val = buf.subarray(d + 16, d + dsize)
          const text = () => val.toString('utf8').trim()
          if (type === '\xa9nam') tags.title = text()
          else if (type === '\xa9ART' || (type === 'aART' && !tags.artist)) tags.artist = text()
          else if (type === '\xa9alb') tags.album = text()
          else if (type === 'covr' && !tags.picture && val.length > 64)
            tags.picture = { bytes: Buffer.from(val), ext: kind === 14 ? '.png' : '.jpg' }
        }
      }
      p += size
    }
  }
  try {
    walk(0, buf.length, '')
  } catch {
    /* damaged file: keep what was read */
  }
  return { tags, duration }
}

// ---------- FLAC (Vorbis comments / picture / duration) ----------
function readFlac(buf) {
  const tags = {}
  let duration = 0
  if (buf.toString('latin1', 0, 4) !== 'fLaC') return { tags, duration }
  let p = 4
  try {
    for (let last = false; !last && p + 4 <= buf.length; ) {
      last = (buf[p] & 0x80) !== 0
      const type = buf[p] & 0x7f
      const len = (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]
      const b = p + 4
      if (type === 0) {
        const rate = (buf[b + 10] << 12) | (buf[b + 11] << 4) | (buf[b + 12] >> 4)
        const total = (buf[b + 13] & 0x0f) * 2 ** 32 + buf.readUInt32BE(b + 14)
        if (rate) duration = total / rate
      } else if (type === 4) {
        let q = b + 4 + buf.readUInt32LE(b)
        const n = buf.readUInt32LE(q)
        q += 4
        for (let i = 0; i < n; i++) {
          const l = buf.readUInt32LE(q)
          const s = buf.toString('utf8', q + 4, q + 4 + l)
          q += 4 + l
          const eq = s.indexOf('=')
          const k = s.slice(0, eq).toUpperCase()
          const v = s.slice(eq + 1).trim()
          if (k === 'TITLE') tags.title = v
          else if (k === 'ARTIST' && !tags.artist) tags.artist = v
          else if (k === 'ALBUM') tags.album = v
        }
      } else if (type === 6 && !tags.picture) {
        let q = b + 4
        const ml = buf.readUInt32BE(q)
        const mime = buf.toString('latin1', q + 4, q + 4 + ml)
        q += 4 + ml
        q += 4 + buf.readUInt32BE(q) + 16
        const dl = buf.readUInt32BE(q)
        tags.picture = { bytes: Buffer.from(buf.subarray(q + 4, q + 4 + dl)), ext: mime.includes('png') ? '.png' : '.jpg' }
      }
      p = b + len
    }
  } catch {
    /* damaged header: keep what was read */
  }
  return { tags, duration }
}

// ---------- helpers ----------
const slug = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'song'
const mb = (n) => (n / 1048576).toFixed(1) + ' MB'

function fromFilename(name) {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/_+/g, ' ')
    .replace(/^\d{1,3}(\s*[-.]\s*|\s+)/, '') // leading track number: "01 - ", "11. ", "3 "
    .trim()
  const parts = base.split(/\s+-\s+/)
  return parts.length >= 2 ? { artist: parts[0], title: parts.slice(1).join(' - ') } : { title: base, artist: '' }
}

// Tidies names from YouTube / download-site rips: "Artist - Topic", "LAGU9.MOBI - …", "[site.me]",
// "(Official Music Video)", "(Lyrics)", "|@channel|", "u0026" …
const SITE = /\b[\w-]+\.(?:com|net|me|mobi|org|io|in|ru|cc|to|co|xyz|info|fm)\b/gi
const JUNK = /[([]\s*(?:official\s*)?(?:music\s*|lyrics?\s*|lyric\s*|audio\s*|hd\s*|hq\s*)*(?:video|audio|lyrics?|visuali[sz]er)\s*[)\]]|\b(?:official\s+)?(?:music|lyric)\s+video\b|\|[^|]*\|?$/gi
const tidy = (s) =>
  (s || '')
    .replace(/u0026/g, '&')
    .replace(/\[[^\]]*\.(?:com|net|me|mobi|org|io|in|ru|cc|to)[^\]]*\]/gi, '')
    .replace(SITE, '')
    .replace(JUNK, '')
    .replace(/\s+-\s+Topic\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–|:]+|[\s\-–|:]+$/g, '')
    .trim()

function cleanNames(title, artist) {
  let t = tidy(title)
  let a = tidy(artist)
  if (!/\s/.test(a)) a = a.replace(/-/g, ' ') // "Billie-Eilish"
  // "Artist - Title" left inside the title, or the artist repeated at its start
  if (!a) {
    const parts = t.split(/\s+-\s+/)
    if (parts.length >= 2) [a, t] = [parts[0], parts.slice(1).join(' - ')]
  }
  if (a && t.toLowerCase().startsWith(a.toLowerCase() + ' - ')) t = t.slice(a.length + 3)
  return { title: t || title, artist: a }
}

function moodsFor(dir) {
  if (!dir) return []
  const out = []
  for (const raw of dir.split('+')) {
    const m = raw.trim().toLowerCase()
    if (MOODS.includes(m)) out.push(m)
    else console.warn(`  ! folder "${dir}": "${raw}" is not a mood (use: ${MOODS.join(', ')})`)
  }
  return out
}

function listSongs() {
  if (!fs.existsSync(SRC)) return []
  const found = []
  for (const entry of fs.readdirSync(SRC, { withFileTypes: true })) {
    if (entry.isFile() && AUDIO_EXT.test(entry.name)) found.push({ file: path.join(SRC, entry.name), dir: '' })
    else if (entry.isDirectory())
      for (const f of fs.readdirSync(path.join(SRC, entry.name)))
        if (AUDIO_EXT.test(f)) found.push({ file: path.join(SRC, entry.name, f), dir: entry.name })
  }
  return found
}

function sidecarCover(file) {
  const base = file.replace(/\.[^.]+$/, '')
  for (const ext of IMAGE_EXT) if (fs.existsSync(base + ext)) return base + ext
  for (const name of ['cover', 'folder'])
    for (const ext of IMAGE_EXT) {
      const p = path.join(path.dirname(file), name + ext)
      if (path.dirname(file) !== SRC && fs.existsSync(p)) return p
    }
  return null
}

// ---------- main ----------
fs.mkdirSync(OUT_AUDIO, { recursive: true })
fs.mkdirSync(OUT_COVER, { recursive: true })
const songs = listSongs()
if (!songs.length) {
  fs.mkdirSync(SRC, { recursive: true })
  console.log(`No songs found. Put your files in ${path.relative(ROOT, SRC)}/<mood>/ and run "npm run music" again.`)
}
console.log(`Reading songs from ${SRC}`)
console.log(hasFfmpeg ? '✓ ffmpeg found: songs will be optimised and loudness-matched' : '• ffmpeg not found: songs are copied as they are (see README to enable optimisation)')

// optional titles.json in the songs folder: { "file name.mp3": { "title": "…", "artist": "…" } }
// for files whose names and tags are messy or missing
const titlesFile = path.join(SRC, 'titles.json')
let titles = {}
try {
  if (fs.existsSync(titlesFile)) titles = JSON.parse(fs.readFileSync(titlesFile, 'utf8'))
} catch (e) {
  console.warn(`  ! titles.json could not be read (${e.message}); using the files' own names`)
}

const tracks = []
const keep = new Set()
const seen = new Set()
let before = 0
let after = 0

for (const { file, dir } of songs) {
  const buf = fs.readFileSync(file)
  const hash = createHash('sha1').update(buf).digest('hex').slice(0, 10)
  if (seen.has(hash)) {
    console.warn(`  ! skipping ${path.basename(file)}: the same file is already in the list`)
    continue
  }
  seen.add(hash)
  const ext = path.extname(file).toLowerCase()
  const isMp3 = ext === '.mp3'
  const isMp4 = ext === '.m4a' || ext === '.aac'
  const isFlac = ext === '.flac'
  const meta = isMp4 ? readMp4(buf) : isFlac ? readFlac(buf) : null
  const { tags } = meta || (isMp3 ? readId3(buf) : { tags: {} })
  const named = fromFilename(path.basename(file))
  const fixed = titles[path.basename(file)] || {}
  const auto = cleanNames(tags.title || named.title, tags.artist || named.artist)
  const title = fixed.title || auto.title
  const artist = fixed.artist ?? auto.artist
  const transcode = hasFfmpeg
  const outExt = transcode ? '.mp3' : ext
  const audioName = `${slug(title)}-${hash}${outExt}`
  const audioPath = path.join(OUT_AUDIO, audioName)
  keep.add(audioPath)

  if (!fs.existsSync(audioPath)) {
    if (transcode) {
      const r = ffmpeg([
        '-i', file, '-map', '0:a:0', '-map_metadata', '-1', '-vn',
        '-ac', '2', '-ar', '44100',
        '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
        '-c:a', 'libmp3lame', '-q:a', '4',
        audioPath,
      ])
      if (r.status !== 0) {
        console.warn(`  ! could not convert ${path.basename(file)}: ${r.stderr?.trim().split('\n').pop()}. Copying it instead.`)
        fs.copyFileSync(file, audioPath)
      }
    } else fs.copyFileSync(file, audioPath)
  }
  const outBuf = fs.readFileSync(audioPath)
  before += buf.length
  after += outBuf.length
  if (!transcode && (ext === '.wav' || ext === '.flac' || buf.length > 15 * 1048576))
    console.warn(`  ! ${path.basename(file)} is ${mb(buf.length)}: an MP3 at 160-192 kbps would load much faster`)

  // cover: sidecar image > embedded art
  let cover = null
  const side = sidecarCover(file)
  const pic = side ? { bytes: fs.readFileSync(side), ext: path.extname(side).toLowerCase() } : tags.picture
  if (pic) {
    const resized = path.join(OUT_COVER, `${hash}.jpg`) // made by ffmpeg
    const raw = path.join(OUT_COVER, `${hash}${pic.ext === '.png' ? '.png' : '.jpg'}`) // original bytes
    let target = [resized, raw].find((p) => fs.existsSync(p))
    if (!target) {
      if (hasFfmpeg) {
        const tmp = path.join(os.tmpdir(), `cover-${hash}${pic.ext}`)
        fs.writeFileSync(tmp, pic.bytes)
        if (ffmpeg(['-i', tmp, '-vf', "scale='min(400,iw)':-2", '-q:v', '4', resized]).status === 0) target = resized
        fs.rmSync(tmp, { force: true })
      }
      if (!target) {
        fs.writeFileSync(raw, pic.bytes)
        target = raw
      }
    }
    keep.add(target)
    cover = `/music/c/${path.basename(target)}`
  }
  const duration = outExt === '.mp3' ? mp3Duration(outBuf, readId3(outBuf).audioStart) : meta?.duration || 0
  tracks.push({
    id: `site:${hash}`,
    title,
    artist,
    album: tags.album || '',
    moods: moodsFor(dir),
    duration: Math.round(duration * 10) / 10,
    src: `/music/a/${audioName}`,
    cover,
    bytes: outBuf.length,
  })
  console.log(`  ✓ ${(dir || '(no mood)').padEnd(18)} ${artist ? artist + ' - ' : ''}${title}  ${mb(outBuf.length)}`)
}

// remove files from songs that were deleted or changed
for (const d of [OUT_AUDIO, OUT_COVER])
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f)
    if (!keep.has(p)) fs.rmSync(p)
  }

// grouped by mood, songs without one last
tracks.sort((a, b) => (a.moods[0] || 'zzz').localeCompare(b.moods[0] || 'zzz') || a.title.localeCompare(b.title))
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ version: 1, tracks }, null, 1))
console.log(
  `\n${tracks.length} songs · ${mb(after)} on the site` +
    (hasFfmpeg && before ? ` (from ${mb(before)}, ${Math.round((1 - after / before) * 100)}% smaller)` : '') +
    `\nWrote ${path.relative(ROOT, path.join(OUT, 'manifest.json'))}`,
)
