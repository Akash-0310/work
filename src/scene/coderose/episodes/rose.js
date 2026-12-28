// FORM//FLUX 01, the rose: a port of FORM//FLUX's episodes/rose.py
// (https://github.com/Sxnjiq/formflux, MIT, see ../LICENSE-formflux.txt).
// Every part is a stack of curved sheets: P[n][nu][nv] points, stored flat as
// x, y, z, w (w is unused) so one array feeds both the GPU texture and the sheets.
// Axis u is the direction text runs, axis v stacks rows.

import { ROSE_COLORS } from '../../../lib/palettes'
import { layoutParts, lerp, lin, smooth } from '../engine/math'
import shaderSource from '../engine/shaders.js?raw'
import sculptureSource from '../engine/Sculpture.jsx?raw'
import typesetSource from '../engine/typeset.js?raw'
import roseSource from './rose.js?raw'

const PETALS = 42
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
// the original stem starts at -1.95; ours reaches down to the moonlit ground
const STEM_FROM = -2.42

/** The parts, in drawing order, with their grid shapes and look (Part in the original). */
const PARTS = [
  { name: 'petals', material: 'petal', n: PETALS, nu: 44, nv: 36, glyph: 0.031, lift: 1.0 },
  { name: 'stem', material: 'leaf', n: 1, nu: 90, nv: 18, glyph: 0.03, lift: 1.5 },
  { name: 'leaves', material: 'leaf', n: 3, nu: 70, nv: 25, glyph: 0.031, lift: 1.0 },
  { name: 'sepals', material: 'leaf', n: 5, nu: 30, nv: 11, glyph: 0.027, lift: 1.0 },
]
const VERTICES = layoutParts(PARTS)

/** Petals on a golden-angle spiral, from bud to bloom. */
function growPetals(out, base, bloom, t) {
  const NU = 44
  const NV = 36
  let o = base * 4
  for (let i = 0; i < PETALS; i++) {
    const k = i / (PETALS - 1)
    // every petal leans out from the bud, outer ones first
    const opening = smooth(0.0, 0.55, bloom - 0.45 * (1 - k))
    const lean = lerp(0.02, 0.98, k ** 1.5) * lerp(0.2, 1.0, opening)
    const cupRate = lerp(15.0, 4.6, k ** 0.8)
    const spread = lerp(1.75, 0.8, k ** 0.7)
    const turn = i * GOLDEN
    for (let a = 0; a < NU; a++) {
      const s = lin(-1, 1, NU, a)
      // walk up the petal: integrate its profile
      const length = lerp(0.98, 1.06, k) * (1 - 0.34 * Math.abs(s) ** 2.8)
      const step = length / NV
      const azimuth = turn + s * spread
      const sinA = Math.sin(azimuth)
      const cosA = Math.cos(azimuth)
      const ruffleWave = Math.sin(5 * s + 9 * k + 0.9 * t)
      let radius = 0
      let height = 0
      for (let b = 0; b < NV; b++) {
        const v = b / (NV - 1)
        const cup = 1.45 * Math.exp(-v * cupRate)
        let lip = smooth(0.55, 1.0, v) * lerp(0.1, 1.75, k) * opening
        lip *= 0.55 + 0.75 * s * s
        const shut = 0.62 * smooth(0.25, 1.0, v) * Math.sqrt(k) * (1 - opening)
        const angle = lean + (1 - lean / 1.6) * cup + lip - shut
        radius += Math.sin(angle) * step
        height += Math.cos(angle) * step
        // wrap it around the heart, one edge under its neighbour
        const ruffle = ruffleWave * v * v * v * k
        let r = radius * (1 + 0.07 * s) + 0.022 * ruffle
        r += 0.2 * k * smooth(0, 0.3, v) * (1 - opening)
        out[o] = r * sinA
        out[o + 1] = height + 0.03 * ruffle - 0.1 * k
        out[o + 2] = r * cosA
        o += 4
      }
    }
  }
}

/** A bent tube: lines of code climbing towards the flower. */
function growStem(out, base, t) {
  const NU = 90
  const SIDES = 18
  const path = new Float64Array(NU * 3)
  const radius = new Float64Array(NU)
  for (let i = 0; i < NU; i++) {
    const y = lin(STEM_FROM, 0.03, NU, i)
    const bend = 0.16 * Math.sin(1.1 * y) + 0.012 * Math.sin(0.8 * t) * y
    path[i * 3] = bend
    path[i * 3 + 1] = y
    path[i * 3 + 2] = 0.05 * Math.cos(1.4 * y) - 0.05
    radius[i] = 0.04 + 0.055 * smooth(-0.22, 0.03, y)
  }
  tube(out, base, path, radius, NU, SIDES)
}

/** Sweep a circle along a path; text runs along the tube (geometry.tube). */
function tube(out, base, path, radius, nu, sides) {
  let o = base * 4
  for (let i = 0; i < nu; i++) {
    const a = i === 0 ? 0 : i - 1
    const b = i === nu - 1 ? nu - 1 : i + 1
    const div = b - a
    let tx = (path[b * 3] - path[a * 3]) / div
    let ty = (path[b * 3 + 1] - path[a * 3 + 1]) / div
    let tz = (path[b * 3 + 2] - path[a * 3 + 2]) / div
    let l = Math.hypot(tx, ty, tz) || 1e-9
    tx /= l
    ty /= l
    tz /= l
    const hx = Math.abs(tx) > 0.9 ? 0 : 1
    const hy = Math.abs(tx) > 0.9 ? 1 : 0
    // side = unit(tangent x helper), other = tangent x side
    let sx = ty * 0 - tz * hy
    let sy = tz * hx - tx * 0
    let sz = tx * hy - ty * hx
    l = Math.hypot(sx, sy, sz) || 1e-9
    sx /= l
    sy /= l
    sz /= l
    const ox = ty * sz - tz * sy
    const oy = tz * sx - tx * sz
    const oz = tx * sy - ty * sx
    for (let j = 0; j < sides; j++) {
      const ang = (2 * Math.PI * j) / (sides - 1)
      const c = Math.cos(ang) * radius[i]
      const s = Math.sin(ang) * radius[i]
      out[o] = path[i * 3] + c * sx + s * ox
      out[o + 1] = path[i * 3 + 1] + c * sy + s * oy
      out[o + 2] = path[i * 3 + 2] + c * sz + s * oz
      o += 4
    }
  }
}

// serrated blades: height, heading, length, lift
const BLADES = [
  [-0.78, 1.3, 0.8, 0.5],
  [-1.1, -1.25, 0.88, 0.46],
  [-1.45, 0.7, 0.62, 0.62],
]

/** Serrated blades: (height, heading, length, lift) each. */
function growLeaves(out, base, t) {
  const NU = 70
  const NV = 25
  let o = base * 4
  for (const [y0, heading, size, lift] of BLADES) {
    const sin = Math.sin(heading)
    const cos = Math.cos(heading)
    for (let a = 0; a < NU; a++) {
      const u = a / (NU - 1)
      let width = 0.27 * Math.max(0, Math.sin(Math.PI * u ** 0.75)) ** 0.85
      width *= 1 + 0.1 * Math.abs(((u * 11) % 1) - 0.5)
      for (let b = 0; b < NV; b++) {
        const s = lin(-1, 1, NV, b)
        const outward = u + 0.05 * Math.abs(s) * (1 - u)
        let up = lift * Math.sin(1.9 * u) - 0.62 * u ** 2.6
        up += 0.3 * width * Math.abs(s)
        up += 0.02 * Math.sin(1.3 * t + 4 * u)
        const side = s * width
        out[o] = size * (outward * sin + side * cos) + 0.16 * Math.sin(1.1 * y0)
        out[o + 1] = y0 + size * up
        out[o + 2] = size * (outward * cos - side * sin)
        o += 4
      }
    }
  }
}

/** Five small green blades holding the flower. */
function growSepals(out, base, bloom) {
  const NU = 30
  const NV = 11
  let o = base * 4
  for (let j = 0; j < 5; j++) {
    const a = (j * 2 * Math.PI) / 5 + 0.3
    const sinA = Math.sin(a)
    const cosA = Math.cos(a)
    for (let i = 0; i < NU; i++) {
      const u = i / (NU - 1)
      const width = 0.15 * Math.max(0, Math.sin(Math.PI * (0.16 + 0.84 * u))) ** 0.9
      const r = 0.06 + 0.5 * u * lerp(0.75, 1.0, bloom)
      const y = -0.08 - 0.1 * Math.sin(Math.PI * u) - 0.22 * u * u * bloom
      for (let b = 0; b < NV; b++) {
        const s = lin(-1, 1, NV, b)
        out[o] = r * sinA + s * width * cosA
        out[o + 1] = y
        out[o + 2] = r * cosA - s * width * sinA
        o += 4
      }
    }
  }
}

/** Opening of the flower at time t of the original timeline (bud 0.16 .. bloom 1). */
const bloomAt = (t) => 0.16 + 0.84 * smooth(5.6, 11.4, t)

/** The whole flower at time t, written into `out` (VERTICES * 4 floats). */
function pose(out, t, bloom = bloomAt(t)) {
  const breath = 0.012 * Math.sin(1.6 * t)
  const sway = 0.03 * Math.sin(0.9 * t)
  const [petals, stem, leaves, sepals] = PARTS
  growPetals(out, petals.offset, bloom + breath, t)
  growStem(out, stem.offset, t)
  growLeaves(out, leaves.offset, t)
  growSepals(out, sepals.offset, bloom)
  for (let i = 0; i < VERTICES; i++) {
    const lever = smooth(-2.4, 0.6, out[i * 4 + 1])
    out[i * 4] += sway * lever
  }
  return out
}

/** The second at which each vertex is typed, flat in part order. */
function births() {
  const out = new Float32Array(VERTICES)
  let o = 0
  for (let i = 0; i < PETALS; i++) {
    const k = i / (PETALS - 1)
    for (let a = 0; a < 44; a++) {
      const s = lin(-1, 1, 44, a)
      for (let b = 0; b < 36; b++) out[o++] = 1.9 + 3.3 * k ** 0.9 + 0.9 * (b / 35) + 0.15 * Math.abs(s)
    }
  }
  for (let a = 0; a < 90; a++) for (let b = 0; b < 18; b++) out[o++] = -1.1 + 1.7 * (a / 89)
  for (const start of [1.2, 0.9, 0.6]) for (let a = 0; a < 70; a++) for (let b = 0; b < 25; b++) out[o++] = start + 1.2 * (a / 69)
  for (let j = 0; j < 5; j++) for (let a = 0; a < 30; a++) for (let b = 0; b < 11; b++) out[o++] = 1.7 + 0.8 * (a / 29)
  return out
}

/** 0 deep colour .. 1 pale colour, per vertex. */
function tones() {
  const out = new Float32Array(VERTICES)
  const clip = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
  let o = 0
  for (let i = 0; i < PETALS; i++) {
    const k = i / (PETALS - 1)
    for (let a = 0; a < 44; a++) {
      const s = lin(-1, 1, 44, a)
      for (let b = 0; b < 36; b++) {
        const v = b / 35
        const rim = smooth(0.8, 1.0, v) + 0.5 * smooth(0.75, 1.0, Math.abs(s))
        out[o++] = clip(0.06 + 0.62 * k * v + 0.55 * rim)
      }
    }
  }
  for (let a = 0; a < 90 * 18; a++) out[o++] = 0.25
  for (let j = 0; j < 3; j++)
    for (let a = 0; a < 70; a++)
      for (let b = 0; b < 25; b++) {
        const edge = Math.abs(lin(-1, 1, 25, b))
        const vein = smooth(0.12, 0.0, edge) + 0.5 * smooth(0.8, 1.0, edge)
        out[o++] = clip(0.15 + vein)
      }
  for (let a = 0; a < 5 * 30 * 11; a++) out[o++] = 0.35
  return out
}

// shade, deep, pale: the rose episode's palette, kept exact for crimson
const PETAL = [
  [0.3, 0.0, 0.09],
  [1.0, 0.02, 0.33],
  [1.0, 0.47, 0.75],
]
const LEAF = [
  [0.0, 0.1, 0.07],
  [0.02, 0.3, 0.17],
  [0.16, 0.56, 0.36],
]
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
function petalPalette(id) {
  if (!ROSE_COLORS[id] || id === 'crimson') return PETAL
  const p = ROSE_COLORS[id]
  return [rgb(p.base), rgb(p.body), rgb(p.sheen)]
}

/** Everything the engine needs to bring the rose to life. */
export default function build() {
  return {
    parts: PARTS,
    vertices: VERTICES,
    palette: (color) => PARTS.map((p) => (p.material === 'petal' ? petalPalette(color) : LEAF)),
    lights: { key: [-0.5, 0.95, 0.7], ambient: 0.42 },
    lightTarget: [0, -0.3, 0],
    restTime: 11,
    // the Unique rose is written only in the letters of her name, repeating along every row
    letters: 'aastha',
    cues: [
      [0.0, roseSource, 'growStem'],
      [1.3, roseSource, 'growLeaves'],
      [2.8, roseSource, 'growPetals'],
      [6.0, typesetSource, 'layText'],
      [8.0, roseSource, 'pose'],
      [10.0, shaderSource, 'drift'],
      [12.2, sculptureSource, 'renderFrame'],
    ],
    pose: (out, t, extra = 0) => pose(out, t, bloomAt(t) + extra),
    births,
    tones,
    // planted in the ground, leaning towards the viewer, turning slowly
    place: { scale: 1.3, ground: STEM_FROM, tilt: 0.24, spin: 0.075, head: 0.35, hit: 1.25 },
    colorable: true,
    bloomable: true,
    burstAt: 11.4,
  }
}
