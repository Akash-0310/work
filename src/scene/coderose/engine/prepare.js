// Typeset a finished sculpture once and schedule every character: FORM//FLUX's
// Studio.typeset (https://github.com/Sxnjiq/formflux, MIT). Runs in the pose worker,
// so the page never waits on it; everything it returns is plain arrays.
import { ROSE_COLORS } from '../../../lib/palettes'
import { random } from './math'
import { layer, makeQuotes } from './quotes'
import { typeset } from './typeset'

export const TEX_W = 1024 // pose texture width: one vertex per texel

export function prepare(ep) {
  const vertices = ep.vertices
  const texH = Math.ceil(vertices / TEX_W)
  const P = new Float32Array(TEX_W * texH * 4)
  const restTime = ep.restTime ?? 11
  const duration = ep.duration ?? 15
  ep.pose(P, restTime)
  const vertexBirth = ep.births()
  const text = typeset(ep.parts, P, vertexBirth, ep.tones(P))
  const n = text.count
  const rng = random(7)
  const drift = { from: 8, until: 14, share: 0.035, ...ep.drift }
  const a = new Float32Array(n * 4) // scale, char, part, seed
  const b = new Float32Array(n * 4) // birth, tone, release, typed x
  const c = new Float32Array(n * 4) // gain, rest spacing u, v
  const staticGain = ep.staticGain?.(text, P)
  for (let i = 0; i < n; i++) {
    const seed = rng.random()
    a[i * 4] = text.scale[i]
    a[i * 4 + 2] = text.part[i]
    a[i * 4 + 3] = seed
    b[i * 4] = text.birth[i] + 0.22 * seed
    b[i * 4 + 1] = text.tone[i]
    c[i * 4] = (ep.parts[text.part[i]].lift ?? 1) * (staticGain ? staticGain[i] : 1)
  }
  // when (if ever) each character detaches
  for (let i = 0; i < n; i++) {
    const when = rng.uniform(drift.from, drift.until)
    b[i * 4 + 2] = rng.random() < drift.share ? when : -1
  }
  // each row quotes the line of code active when it is typed
  const typedLine = makeQuotes(ep.cues, duration)
  const starts = text.rowStart
  for (let r = 0; r < starts.length; r++) {
    const from = starts[r]
    const to = r + 1 < starts.length ? starts[r + 1] : n
    let moment
    if (ep.formed) moment = rng.uniform(0, duration) // quote the whole program, not one cue
    else {
      const rowBirths = []
      for (let i = from; i < to; i++) rowBirths.push(b[i * 4])
      rowBirths.sort((x, y) => x - y)
      moment = rowBirths[rowBirths.length >> 1]
    }
    const [string, x] = typedLine(Math.max(moment, 0), ep.formed)
    for (let i = from; i < to; i++) {
      const pick = text.column[i] % string.length
      // an episode may spell a word instead of quoting code: it repeats along the row
      a[i * 4 + 1] = layer(ep.letters ? ep.letters[text.column[i] % ep.letters.length] : string[pick])
      b[i * 4 + 3] = x[pick % x.length]
    }
  }
  // characters that keep the scale of their surface remember its spacing at rest
  if (ep.nearTint) {
    const w = text.weight
    for (let i = 0; i < n; i++) {
      const fu = w[i * 4 + 2] + w[i * 4 + 3]
      const fv = w[i * 4 + 1] + w[i * 4 + 3]
      const q = [0, 1, 2, 3].map((k) => text.corner[i * 4 + k] * 4)
      let du = 0
      let dv = 0
      for (let k = 0; k < 3; k++) {
        const u = (P[q[2] + k] - P[q[0] + k]) * (1 - fv) + (P[q[3] + k] - P[q[1] + k]) * fv
        const v = (P[q[1] + k] - P[q[0] + k]) * (1 - fu) + (P[q[3] + k] - P[q[2] + k]) * fu
        du += u * u
        dv += v * v
      }
      c[i * 4 + 1] = Math.max(Math.sqrt(du), 1e-6)
      c[i * 4 + 2] = Math.max(Math.sqrt(dv), 1e-6)
    }
    for (const name of ep.restRows ?? []) {
      const index = ep.parts.findIndex((p) => p.name === name)
      const rows = []
      for (let i = 0; i < n; i++) if (text.part[i] === index) rows.push(c[i * 4 + 2])
      rows.sort((x, y) => x - y)
      const q75 = rows[Math.floor(0.75 * (rows.length - 1))]
      for (let i = 0; i < n; i++) if (text.part[i] === index) c[i * 4 + 2] = q75
    }
  }
  // the dark sheets: two triangles per grid cell, every part
  const vertexPart = new Float32Array(vertices)
  let faces = 0
  for (const p of ep.parts) faces += p.n * (p.nu - 1) * (p.nv - 1) * 6
  const index = new Uint32Array(faces)
  let f = 0
  ep.parts.forEach((p, k) => {
    vertexPart.fill(k, p.offset, p.offset + p.count)
    for (let s = 0; s < p.n; s++) {
      const base = p.offset + s * p.nu * p.nv
      for (let u = 0; u < p.nu - 1; u++)
        for (let v = 0; v < p.nv - 1; v++) {
          const i = base + u * p.nv + v
          const j = i + p.nv
          index[f++] = i
          index[f++] = j
          index[f++] = j + 1
          index[f++] = i
          index[f++] = j + 1
          index[f++] = i + 1
        }
    }
  })
  // what the page needs to know, without any functions
  const palettes = {}
  for (const id of ep.colorable ? Object.keys(ROSE_COLORS) : ['default']) palettes[id] = ep.palette(id)
  const info = {
    vertices,
    texH,
    count: n,
    parts: ep.parts.map((p) => ({ name: p.name, relief: p.relief ?? 0, ramp: !!p.ramp })),
    palettes,
    lights: { keyGain: 1.05, ambient: 0.3, rim: 0.55, through: 0.3, span: 2.6, ...ep.lights },
    lightTarget: ep.lightTarget ?? [0, 0, 0],
    fill: ep.fill ?? 0.2,
    settle: ep.settle ?? [0.45, 0.8],
    sparkle: ep.sparkle ?? 1,
    swap: ep.swap ?? [0.62, -1.0],
    letters: ep.letters || '',
    hollow: ep.hollow ?? 1,
    nearTint: !!ep.nearTint,
    place: { tilt: 0, ...ep.place },
    colorable: !!ep.colorable,
    bloomable: !!ep.bloomable,
    burstAt: ep.burstAt ?? 0,
    poseHz: ep.poseHz ?? 0,
  }
  const arrays = { P, corner: text.corner, weight: text.weight, a, b, c, vertexBirth, vertexPart, index }
  return { info, arrays }
}
