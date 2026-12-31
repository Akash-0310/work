import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Songs and photos are not part of the repo: `npm run media` builds them into ../netlify-media
// (the separate media site, see netlify.toml). In dev, serve /music/* and /photos/* from there,
// or from dist/ for older `npm run release` builds, unless public/ has its own copy.
const TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

function mediaFolders() {
  return {
    name: 'media-folders',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      for (const kind of ['music', 'photos']) serveFolder(server, root, kind)
    },
  }
}

// The New Year card is its own small page (midnight/index.html). Hosts serve it at /midnight
// by themselves; the dev and preview servers need the slash.
function midnightPage() {
  const slash = (server) => {
    server.middlewares.use((req, res, next) => {
      if (!/^\/midnight(\?|$)/.test(req.url)) return next()
      res.statusCode = 302
      res.setHeader('Location', req.url.replace('/midnight', '/midnight/'))
      res.end()
    })
  }
  return { name: 'midnight-page', configureServer: slash, configurePreviewServer: slash }
}

function serveFolder(server, root, kind) {
  const media = path.join(root, '..', 'netlify-media', kind)
  const dir = fs.existsSync(media) ? media : path.join(root, 'dist', kind)
  server.middlewares.use(`/${kind}`, (req, res, next) => {
        if (fs.existsSync(path.join(root, 'public', kind))) return next() // a public/ copy wins
        const rel = decodeURIComponent((req.url || '/').split('?')[0])
        const file = path.join(dir, rel)
        if (!file.startsWith(dir + path.sep)) return next() // stay inside the folder
        let stat
        try {
          stat = fs.statSync(file)
        } catch {
          return next()
        }
        if (!stat.isFile()) return next()
        const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'
        res.setHeader('Content-Type', type)
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Cache-Control', 'no-cache')
        // byte ranges, so seeking inside a song works
        const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
        if (m) {
          let start = m[1] ? Number(m[1]) : stat.size - Number(m[2])
          let end = m[1] && m[2] ? Number(m[2]) : stat.size - 1
          start = Math.max(0, start)
          end = Math.min(end, stat.size - 1)
          if (start > end) {
            res.statusCode = 416
            res.setHeader('Content-Range', `bytes */${stat.size}`)
            return res.end()
          }
          res.statusCode = 206
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
          res.setHeader('Content-Length', end - start + 1)
          if (req.method === 'HEAD') return res.end()
          return fs.createReadStream(file, { start, end }).pipe(res)
        }
        res.setHeader('Content-Length', stat.size)
        if (req.method === 'HEAD') return res.end()
        fs.createReadStream(file).pipe(res)
  })
}

// With no local copy of the songs or photos, dev passes them through from the live media site,
// like the redirects in netlify.toml (keep the address the same in both).
const MEDIA_SITE = 'https://rose-foru-media.netlify.app'

function mediaProxy() {
  const root = path.dirname(fileURLToPath(import.meta.url))
  const proxy = {}
  for (const kind of ['music', 'photos']) {
    const local = [['public'], ['..', 'netlify-media'], ['dist']]
    if (local.some((dir) => fs.existsSync(path.join(root, ...dir, kind)))) continue
    proxy[`/${kind}/`] = { target: MEDIA_SITE, changeOrigin: true }
  }
  return proxy
}

export default defineConfig({
  plugins: [react(), mediaFolders(), midnightPage()],
  server: { host: true, port: 5173, proxy: mediaProxy() },
  preview: { host: true },
  // the code sculptures' pose worker loads each sculpture on demand
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: { main: 'index.html', midnight: 'midnight/index.html' },
      output: {
        manualChunks(id) {
          // React and the small shared helpers on their own, so the midnight card
          // does not fetch the 3D code
          if (/node_modules\/(react|react-dom|scheduler)\/|commonjsHelpers|vite\/(preload-helper|modulepreload)/.test(id)) return 'react'
          if (/node_modules\/three\/build\//.test(id)) return 'three'
          if (/node_modules\/(@react-three|postprocessing|three|three-stdlib)\//.test(id)) return 'r3f'
        },
      },
    },
  },
})
