#!/usr/bin/env node
// Builds the media site: the songs and photos, which never go into the (public) repo.
//
//   npm run media          → ../netlify-media/  (next to the project)
//     music/   from A/music  (build-music.mjs)
//     photos/  from A/photo  (build-photos.mjs)
//     _headers caching rules
//
// Upload that folder by drag-and-drop to the media site on Netlify whenever songs or
// photos change. The main site is built from GitHub and passes /music/* and /photos/*
// through to it (see netlify.toml), so they stay on the site's own address.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.resolve(ROOT, process.argv[2] || path.join('..', 'netlify-media'))
fs.mkdirSync(OUT, { recursive: true })

const run = (script, out) => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), '--out', out], { stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
run('build-photos.mjs', path.join(OUT, 'photos'))
run('build-music.mjs', path.join(OUT, 'music'))

fs.writeFileSync(
  path.join(OUT, '_headers'),
  `# Song, cover and photo files are content-hashed: cache them forever. The lists are checked on every visit.
/music/a/*
  Cache-Control: public, max-age=31536000, immutable
/music/c/*
  Cache-Control: public, max-age=31536000, immutable
/music/manifest.json
  Cache-Control: public, max-age=0, must-revalidate
/photos/p/*
  Cache-Control: public, max-age=31536000, immutable
/photos/manifest.json
  Cache-Control: public, max-age=0, must-revalidate
`,
)
console.log(`\nMedia site ready: ${OUT}\nDrag that folder onto the media site's Deploys page on Netlify.`)
