import fs from 'node:fs'
import path from 'node:path'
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

export default defineConfig({
  plugins: [react(), mediaFolders()],
  server: { host: true, port: 5173 },
  preview: { host: true },
  // the code sculptures' pose worker loads each sculpture on demand
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei', '@react-three/postprocessing', 'postprocessing'],
        },
      },
    },
  },
})
