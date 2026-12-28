import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run release` writes the songs straight into dist/music (they are stored only once, to save disk).
// In dev, serve /music/* from dist/music when public/music doesn't exist, so songs still play locally.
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

function musicFromDist() {
  return {
    name: 'music-from-dist',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      const dir = path.join(root, 'dist', 'music')
      server.middlewares.use('/music', (req, res, next) => {
        if (fs.existsSync(path.join(root, 'public', 'music'))) return next() // the normal public/ copy wins
        const rel = decodeURIComponent((req.url || '/').split('?')[0])
        const file = path.join(dir, rel)
        if (!file.startsWith(dir + path.sep)) return next() // stay inside dist/music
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
    },
  }
}

export default defineConfig({
  plugins: [react(), musicFromDist()],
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
