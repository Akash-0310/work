#!/usr/bin/env node
// Turns the photos in A/photo into built-in memories that ship with the website.
//
//   A/photo/  (next to the project) ← put your JPG / PNG / WEBP photos here (NOT deployed itself)
//
//   npm run photos → writes public/photos/ (deployed with the site)
//     p/<name>-<hash>.jpg  the photo, content-hashed so browsers cache it forever
//     manifest.json       the list the app reads at startup
//
// Photos appear in the order of their file names. Runs are incremental and removed photos are deleted.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// `--out <dir>` writes somewhere else, e.g. the media folder (npm run media)
const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
const OUT_ARG = outIdx >= 0 ? args.splice(outIdx, 2)[1] : null
const SRC = (() => {
  if (args[0]) return path.resolve(args[0])
  for (const name of ['photo', 'photos']) {
    const p = path.join(ROOT, '..', name)
    if (fs.existsSync(p)) return p
  }
  return path.join(ROOT, 'photos-src')
})()
const OUT = OUT_ARG ? path.resolve(ROOT, OUT_ARG) : path.join(ROOT, 'public', 'photos')
const OUT_IMG = path.join(OUT, 'p')
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i
const BIG = 2.5 * 1048576

// ---------- image size (JPEG SOF + EXIF orientation, PNG IHDR, WEBP VP8/VP8L/VP8X) ----------
function jpegSize(b) {
  let p = 2
  let orientation = 1
  while (p + 9 < b.length) {
    if (b[p] !== 0xff) {
      p++
      continue
    }
    const marker = b[p + 1]
    const len = b.readUInt16BE(p + 2)
    if (marker === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') {
      const t = p + 10 // TIFF header
      const le = b.toString('latin1', t, t + 2) === 'II'
      const r16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o))
      const r32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o))
      const ifd = t + r32(t + 4)
      const n = r16(ifd)
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12
        if (r16(e) === 0x0112) orientation = r16(e + 8)
      }
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const h = b.readUInt16BE(p + 5)
      const w = b.readUInt16BE(p + 7)
      return orientation >= 5 ? { width: h, height: w } : { width: w, height: h } // browsers apply EXIF rotation
    }
    p += 2 + len
  }
  return null
}

function imageSize(b) {
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return jpegSize(b)
    if (b.toString('latin1', 1, 4) === 'PNG') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      const kind = b.toString('latin1', 12, 16)
      if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
      if (kind === 'VP8L') {
        const v = b.readUInt32LE(21)
        return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }
      }
      if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
    }
  } catch {
    /* unreadable header */
  }
  return null
}

const slug = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'photo'
const mb = (n) => (n / 1048576).toFixed(1) + ' MB'

// ---------- main ----------
fs.mkdirSync(OUT_IMG, { recursive: true })
const files = fs.existsSync(SRC)
  ? fs
      .readdirSync(SRC, { withFileTypes: true })
      .filter((e) => e.isFile() && IMAGE_EXT.test(e.name))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  : []
console.log(`Reading photos from ${SRC}`)
if (!files.length) console.log('No photos found.')

const photos = []
const keep = new Set()
const seen = new Set()
let total = 0
for (const name of files) {
  const buf = fs.readFileSync(path.join(SRC, name))
  const hash = createHash('sha1').update(buf).digest('hex').slice(0, 10)
  if (seen.has(hash)) {
    console.warn(`  ! skipping ${name}: the same photo is already in the list`)
    continue
  }
  seen.add(hash)
  const ext = path.extname(name).toLowerCase().replace('.jpeg', '.jpg')
  const outName = `${slug(name.replace(/\.[^.]+$/, ''))}-${hash}${ext}`
  const outPath = path.join(OUT_IMG, outName)
  keep.add(outPath)
  if (!fs.existsSync(outPath)) fs.copyFileSync(path.join(SRC, name), outPath)
  const size = imageSize(buf) || { width: 4, height: 3 }
  if (buf.length > BIG) console.warn(`  ! ${name} is ${mb(buf.length)}: a 1600 px JPEG (~300 KB) would load much faster`)
  total += buf.length
  photos.push({ id: `site-photo:${hash}`, name, src: `/photos/p/${outName}`, ...size })
  console.log(`  ✓ ${name}  ${size.width}×${size.height}  ${mb(buf.length)}`)
}

for (const f of fs.readdirSync(OUT_IMG)) {
  const p = path.join(OUT_IMG, f)
  if (!keep.has(p)) fs.rmSync(p)
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ version: 1, photos }, null, 1))
console.log(`\n${photos.length} photos · ${mb(total)} on the site\nWrote ${path.relative(ROOT, path.join(OUT, 'manifest.json'))}`)
