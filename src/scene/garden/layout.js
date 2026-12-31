// What grows where on the garden island. Everything is in the island's own space:
// y = 0 is the rim, the ground rises to a low mound in the middle.
import { FLOWERS, NIGHT } from './atlas'

export const R = 2.6 // radius of the island
export const TEX_W = 256 // flowers per row of the facts texture

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return h - Math.floor(h)
}
export function noise2(x, y) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi))
  const v = (y - yi) ** 2 * (3 - 2 * (y - yi))
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** The island is not a perfect circle: its edge wanders in and out. */
export const rimAt = (angle) => R * (0.95 + 0.05 * Math.sin(angle * 3 + 1) + 0.035 * Math.sin(angle * 7 + 2.4))

export function heightAt(x, z) {
  const k = Math.min(1, Math.hypot(x, z) / R)
  return 0.8 * (1 - k * k) + (noise2(x * 1.3 + 9, z * 1.3) - 0.5) * 0.16 * (1 - k * 0.5)
}

// [picture, share, height range, glow]: the flowers by day that turn into glowing night twins,
// then the ones that open from a bud after dark
const DAY = [
  ['rose', 0.2, [0.64, 0.98], 1], ['peony', 0.16, [0.66, 1.0], 1], ['tulip', 0.11, [0.6, 0.86], 1],
  ['ranunculus', 0.12, [0.6, 0.86], 1], ['marigold', 0.08, [0.54, 0.76], 1], ['lotus', 0.11, [0.66, 0.96], 1],
  ['lavender', 0.06, [0.8, 1.1], 1], ['mogra', 0.1, [0.58, 0.86], 1], ['leaves', 0.07, [0.55, 0.8], 0.6],
]
const DARK = [
  ['moon_bud', 'moon_open_a', 0.2, 0.46, 0.75], ['moon_bud', 'moon_open_b', 0.16, 0.44, 0.75], ['brahma_bud', 'brahma_open', 0.24, 0.56, 0.7],
  ['biolum', 'biolum', 0.26, 0.54, 2.2], ['raat_ki_rani', 'raat_ki_rani', 0.14, 0.6, 0.6],
]

function pick(list, share, u) {
  let left = u * list.reduce((s, k) => s + k[share], 0)
  for (const k of list) if ((left -= k[share]) <= 0) return k
  return list[list.length - 1]
}

/**
 * Every plant as four rows of numbers, one texel each per row:
 *   root x y z, height | first picture | second picture | aspects, seed, extra
 * extra packs glow, which picture file, and mirroring: see FLOWER_VS.
 */
export function plant(count = 540) {
  const rand = rng(4242)
  const rows = Math.ceil(count / TEX_W)
  const facts = new Float32Array(TEX_W * rows * 4 * 5)
  const put = (row, i, v) => facts.set(v, (row * rows * TEX_W + i) * 4)
  const heads = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  const fringe = Math.round(count * 0.17) // leaves and small blooms spilling over the edge
  for (let i = 0; i < count; i++) {
    const edge = i >= count - fringe
    // a sunflower spiral, shaken: even cover without rows
    const angle = edge ? ((i - count + fringe) / fringe) * Math.PI * 2 + rand() * 0.05 : i * golden + (rand() - 0.5) * 0.5
    const k = edge ? 0.95 + rand() * 0.05 : Math.sqrt((i + 0.5) / (count - fringe)) * 0.97
    const r = rimAt(angle) * k
    const x = Math.cos(angle) * r + (edge ? 0 : (rand() - 0.5) * 0.16)
    const z = Math.sin(angle) * r + (edge ? 0 : (rand() - 0.5) * 0.16)
    const seed = rand()
    const mirror = rand() < 0.5 ? -1 : 1
    let first, second, aspect, height, glow, file
    if (edge ? rand() < 0.55 : false) {
      const f = FLOWERS.leaves
      ;[first, second, aspect, height, glow, file] = [f.day, f.night, [f.aspect, f.aspect], 0.5 + rand() * 0.3, 0.6, 0]
    } else if (rand() < 0.2) {
      const [bud, open, , size, g] = pick(DARK, 2, rand())
      ;[first, second, aspect, height, glow, file] = [NIGHT[bud].rect, NIGHT[open].rect, [NIGHT[bud].aspect, NIGHT[open].aspect], size * (0.8 + rand() * 0.45), g, 1]
    } else {
      const [name, , [lo, hi], g] = pick(DAY, 1, rand())
      const f = FLOWERS[name]
      ;[first, second, aspect, height, glow, file] = [f.day, f.night, [f.aspect, f.aspect], lo + rand() * (hi - lo), g, 0]
    }
    if (edge) height *= 0.8
    const lift = file ? 0.12 + rand() * 0.2 : rand() * 0.08
    const y = edge ? -0.06 : heightAt(x, z) + lift - 0.03
    put(0, i, [x, y, z, height])
    put(1, i, first)
    put(2, i, second)
    put(3, i, [aspect[0], aspect[1], seed, glow])
    // which way it leans: outward, more toward the rim
    put(4, i, [Math.cos(angle) * k * (edge ? 1.0 : 0.38), Math.sin(angle) * k * (edge ? 1.0 : 0.38), file, mirror])
    if (!edge) heads.push({ x: x + Math.cos(angle) * k * 0.2 * height, y: y + height * 0.8, z: z + Math.sin(angle) * k * 0.2 * height })
  }
  return { facts, rows, count, heads }
}

/** Curved blades in tufts: root + facing, then height, width, lean, colour family. */
export function sow(blades) {
  const rand = rng(77177)
  const root = new Float32Array(blades * 4)
  const shape = new Float32Array(blades * 4)
  let n = 0
  while (n < blades) {
    const angle = rand() * Math.PI * 2
    const rim = rimAt(angle)
    const r = rim * Math.min(0.995, Math.sqrt(rand()) * 1.03)
    const tall = 0.16 + rand() ** 1.3 * 0.26
    const kind = rand()
    const m = 6 + Math.floor(rand() * 11)
    for (let j = 0; j < m && n < blades; j++, n++) {
      const a = rand() * Math.PI * 2
      const q = Math.sqrt(rand()) * 0.06
      const x = Math.cos(angle) * r + Math.cos(a) * q
      const z = Math.sin(angle) * r + Math.sin(a) * q
      const facing = r > rim * 0.9 ? angle + (rand() - 0.5) * 1.6 : a + (rand() - 0.5) * 0.9
      const h = tall * (0.55 + rand() * 0.6) * (rand() < 0.04 && r < rim * 0.85 ? 1.6 : 1)
      root.set([x, heightAt(x, z) - 0.015, z, facing], n * 4)
      shape.set([h, 0.006 + rand() * 0.008, 0.2 + rand() * 0.6 + (r > rim * 0.9 ? 0.3 : 0), kind < 0.1 ? 3.5 + rand() * 0.5 : Math.floor(kind * 3.4) + rand() * 0.6], n * 4)
    }
  }
  return { root, shape }
}
