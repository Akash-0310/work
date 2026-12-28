// FORM//FLUX OBJECT_006, the digital bouquet: roses grow from the ground, then tie themselves.
// A port of FORM//FLUX's episodes/bouquet.py (https://github.com/Sxnjiq/formflux, MIT,
// see ../LICENSE-formflux.txt). The burgundy pixel haze behind it gives way to the site's night.
import { clip, ellipsoid, layoutParts, lerp, lin, pchip, random, smooth, tubes, v3 } from '../engine/math'
import bouquetSource from './bouquet.js?raw'

const UP = [0, 1, 0]
const FRONT = [0, 0, 1]
const WAIST = [0, 0.86, 0]
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
// colour, place in the bouquet x y, size, opening 0..1, opening hour
const ROSES = [
  ['pearl', 0.03, 2.03, 0.385, 1.0, 7.9],
  ['crimson', -0.5, 1.93, 0.36, 0.92, 8.7],
  ['pink', 0.55, 1.9, 0.365, 0.95, 8.3],
  ['blush', -0.21, 1.58, 0.345, 0.9, 9.3],
  ['crimson', 0.32, 1.55, 0.325, 0.8, 9.9],
  ['blush', 0.36, 2.42, 0.36, 0.95, 8.9],
  ['pink', -0.32, 2.45, 0.35, 0.88, 9.5],
  ['pearl', -0.86, 1.62, 0.31, 0.78, 9.7],
  ['pearl', 0.93, 2.2, 0.31, 0.82, 9.2],
  ['blush', -0.88, 2.2, 0.32, 0.84, 10.0],
  ['crimson', 0.05, 2.82, 0.31, 0.72, 10.2],
  ['blush', 0.88, 1.58, 0.29, 0.7, 10.4],
  ['pink', 0.58, 2.84, 0.265, 0.22, 10.0],
  ['pearl', -0.52, 2.86, 0.255, 0.16, 10.3],
  ['crimson', -0.98, 2.6, 0.25, 0.14, 10.1],
]
const COLOURS = ['blush', 'pink', 'pearl', 'crimson']
const COUNT = ROSES.length
const KIND = ROSES.map((r) => COLOURS.indexOf(r[0]))
const SIZE = ROSES.map((r) => r[3])
const FULLNESS = ROSES.map((r) => r[4])
const OPENING = ROSES.map((r) => r[5] - 0.6)
const PETALS = 26
const NODES = 72 // points along each stem

/** The same curve with points at equal distances; also its length. */
function evenOut(path, count) {
  const walk = [0]
  for (let i = 1; i < path.length; i++) walk.push(walk[i - 1] + v3.len(v3.sub(path[i], path[i - 1])))
  const total = walk[walk.length - 1]
  const out = []
  let j = 0
  for (let c = 0; c < count; c++) {
    const at = (total * c) / (count - 1)
    while (j < walk.length - 2 && walk[j + 1] < at) j++
    const f = walk[j + 1] > walk[j] ? clip((at - walk[j]) / (walk[j + 1] - walk[j]), 0, 1) : 0
    out.push(v3.lerp(path[j], path[j + 1], f))
  }
  return [out, total]
}

/** Two curves for each stem: free in the field, then gathered. */
function plan() {
  const rng = random(12)
  const field = []
  const tied = []
  const looks = []
  ROSES.forEach(([, x, y, size], i) => {
    const depth = 1 - (x / 1.25) ** 2 - ((y - 2.02) / 1.05) ** 2
    const z = 0.72 * Math.sqrt(Math.max(depth, 0.02)) - 0.12
    const look = v3.unit([0.85 * x, 0.62 * (y - 1.62), 0.42 + z])
    const head = v3.sub([x, y, z], v3.scale(look, 0.42 * size))
    const a = 2.4 * i + 0.5
    const r = 0.1 + 0.3 * Math.sqrt((i + 0.5) / COUNT)
    const foot = [0.34 * x + 0.06 * Math.cos(a), -0.05, 0.62 * r * Math.sin(a)]
    const waist = v3.add(WAIST, v3.scale([Math.cos(a + 2.6), 0, Math.sin(a + 2.6)], 0.075 * Math.sqrt(i / 14)))
    const neck = v3.sub(v3.lerp(waist, head, 0.55), [0, 0, 0.05])
    tied.push([foot, v3.lerp(foot, waist, 0.5), waist, neck, head])
    const wild = [head[0] * 0.96 + rng.normal() * 0.05, head[1] + rng.normal() * 0.1, head[2] + rng.normal() * 0.06]
    wild[1] = 1.02 * y - 0.12 + 0.22 * rng.uniform(-1, 1)
    const bow = [0, 1, 2].map(() => [rng.normal() * 0.085, 0, rng.normal() * 0.06])
    const shrink = (p, k) => [p[0] * k, p[1], p[2]]
    field.push([
      foot,
      v3.add(shrink(v3.lerp(foot, wild, 0.25), 0.86), bow[0]),
      v3.add(shrink(v3.lerp(foot, wild, 0.5), 0.76), bow[1]),
      v3.add(shrink(v3.lerp(foot, wild, 0.75), 0.84), bow[2]),
      wild,
    ])
    looks.push(look)
  })
  const curves = (knots) =>
    knots.map((p) => {
      const curve = pchip([0, 0.25, 0.45, 0.72, 1], p)
      return evenOut(Array.from({ length: 300 }, (_, i) => curve(i / 299)), NODES)
    })
  const f = curves(field)
  const g = curves(tied)
  return { FIELD: f.map(([c]) => c), LONG: f.map(([, d]) => d), GATHERED: g.map(([c]) => c), DOME: looks }
}

const { FIELD, LONG, GATHERED, DOME } = plan()
const _rng = random(5)
const SPROUT = (() => {
  const sorted = Array.from({ length: COUNT }, () => _rng.uniform(-1.9, 1.3)).sort((a, b) => a - b)
  return _rng.permutation(COUNT).map((i) => sorted[i])
})()
const CLIMB = Array.from({ length: COUNT }, () => _rng.uniform(7.0, 8.6))
const PHASE = Array.from({ length: COUNT }, () => _rng.uniform(0, 6.28))
const LATE = Array.from({ length: COUNT }, () => _rng.uniform(0, 1))
const GIRTH = SIZE.map((s) => 0.012 + 0.036 * s)
const BUDDING = SPROUT.map((s, i) => Math.min(s * 0.35 + 4.3 + 0.8 * LATE[i], OPENING[i] - 2.6))
const SPIN = Array.from({ length: COUNT }, () => _rng.uniform(0, 6.28))
const LEAF = pchip([0, 0.05, 0.2, 0.42, 0.65, 0.85, 0.95, 1], [0.1, 0.3, 0.82, 1, 0.84, 0.42, 0.16, 0.02])
const SAW = Array.from({ length: 34 }, (_, i) => Math.abs(((i / 33) * 9) % 1 - 0.5) * 2)
// stem, height along it, direction, length
const LEAVES = []
for (let i = 0; i < COUNT; i++)
  [0.2, 0.42, 0.62, 0.8, 0.92].forEach((node, j) => {
    if (!((i + j) % 6)) return
    LEAVES.push([i, node + 0.05 * _rng.uniform(-1, 1), 2.4 * i + 2.5 * j + _rng.uniform(-0.4, 0.4), _rng.uniform(0.36, 0.5) * (1 - 0.06 * j)])
  })
const LOOSE = 9
const DRIFT = (() => {
  const x = Array.from({ length: LOOSE }, (_, i) => _rng.uniform(0.95, 1.45) * (-1) ** i)
  const z = Array.from({ length: LOOSE }, () => _rng.uniform(-0.5, 1.1))
  const speed = Array.from({ length: LOOSE }, () => _rng.uniform(0.42, 0.62))
  const k = Array.from({ length: LOOSE }, () => _rng.uniform(0, 6.28))
  return x.map((_, i) => [x[i], z[i], lin(7.4, 12.6, LOOSE, i), speed[i], k[i]])
})()

// ---- the life of the bouquet ---------------------------------------------

/** Loose stems lean in and cross at one narrow waist: one point of stem i at node q. */
function assembleBouquet(t, i, q) {
  const s = q / (NODES - 1)
  const hand = smooth(0, 1, (t - 10.7 - 0.35 * LATE[i]) / 2.0)
  // the waist closes a little before the flowers come together
  const squeeze = clip(hand * (1.25 - 0.25 * s), 0, 1)
  return v3.lerp(FIELD[i][q], GATHERED[i][q], squeeze)
}

/** Every shoot climbs at its own pace, out of the soil. Writes the stems, returns their paths. */
function growStems(out, base, t) {
  const paths = new Float64Array(COUNT * NODES * 3)
  const girth = new Float64Array(COUNT * NODES)
  const raw = []
  for (let i = 0; i < COUNT; i++) {
    const age = clip((t - SPROUT[i]) / CLIMB[i], 0, 1)
    const reach = LONG[i] * (0.35 * age + 0.65 * age * age * (3 - 2 * age))
    const curve = []
    for (let q = 0; q < NODES; q++) {
      const s = q / (NODES - 1)
      const p = assembleBouquet(t, i, q)
      p[0] += 0.022 * Math.sin(1.1 * t + PHASE[i]) * s * s * (1 - 0.6 * smooth(11, 13, t))
      curve.push(p)
    }
    raw.push(curve)
    // stop each path at its tip; what is not grown yet waits, folded inside the tip
    for (let q = 0; q < NODES; q++) {
      let d = (q / (NODES - 1)) * LONG[i]
      const left = reach - d
      if (left <= 0) d = reach - 1e-5 * left
      const at = clip((d / LONG[i]) * (NODES - 1), 0, NODES - 1.001)
      const j = Math.floor(at)
      const p = v3.lerp(curve[j], curve[j + 1], at - j)
      paths.set(p, (i * NODES + q) * 3)
      girth[i * NODES + q] = GIRTH[i] * thicken(left, 0.16, 0.8)
    }
  }
  const front = new Float64Array(COUNT * 3)
  for (let i = 0; i < COUNT; i++) front.set(FRONT, i * 3)
  tubes(out, base, paths, NODES, 12, (p, q) => girth[p * NODES + q], front)
  return paths
}

/** Round at the very tip, thicker where it is older. */
function thicken(left, tip, mature) {
  const x = clip(left / tip, 0, 1)
  const point = Math.sqrt(clip(1 - (1 - x) ** 2, 0, 1))
  const old = 0.5 + 0.5 * (1 - Math.exp(-Math.max(left, 0) / mature))
  return Math.max(point * old, 0.004)
}

/** Folded at first, each leaf swings out from its stem. */
function generateLeaves(out, base, t, paths) {
  const tidy = smooth(10.9, 12.6, t)
  let o = base * 4
  for (const [stem, node, turn, size] of LEAVES) {
    const since = t - SPROUT[stem] - CLIMB[stem] * node ** 0.8 + 0.5
    const k = 0.002 + 0.998 * smooth(0.0, 2.6, since)
    const held = node < 0.75 ? 0.45 * tidy : 0 // by the hand
    const open = smooth(0.6, 3.0, since) * (1 - held)
    const outward = [Math.sin(turn), 0, Math.cos(turn)]
    const side = [Math.cos(turn), 0, -Math.sin(turn)]
    const fold = lerp(80, 24, open) * (Math.PI / 180)
    const r = (stem * NODES + Math.floor(node * (NODES - 1))) * 3
    const root = [paths[r], paths[r + 1], paths[r + 2]]
    const go = []
    const face = []
    for (let a = 0; a < 34; a++) {
      const s = a / 33
      let lean = lerp(5, 34, open) + lerp(4, 52, open) * s ** 1.3
      lean = (lean + 2 * Math.sin(1.2 * t + 5 * turn)) * (Math.PI / 180)
      go.push(v3.add(v3.scale(UP, Math.cos(lean)), v3.scale(outward, Math.sin(lean))))
      face.push(v3.sub(v3.scale(UP, Math.sin(lean)), v3.scale(outward, Math.cos(lean))))
    }
    const rib = [0, 0, 0]
    for (let a = 0; a < 34; a++) {
      const s = a / 33
      rib[0] += go[a][0]
      rib[1] += go[a][1]
      rib[2] += go[a][2]
      const half = LEAF(s) * 0.3 * (0.94 + 0.06 * SAW[a])
      for (let b = 0; b < 13; b++) {
        const v = lin(-1, 1, 13, b)
        const flat = half * v * Math.cos(fold)
        const lift = half * Math.abs(v) * Math.sin(fold)
        for (let c = 0; c < 3; c++) {
          const p = rib[c] / 34 + 0.1 * go[0][c] * s + flat * side[c] + lift * face[a][c]
          out[o + c] = root[c] + p * size * k
        }
        o += 4
      }
    }
  }
}

/** Size, opening and direction of every rose on its stem. */
function createRoseBud(t, paths) {
  const hand = smooth(10.9, 12.9, t)
  return ROSES.map((_, i) => {
    const swell = smooth(0, 1, (t - BUDDING[i]) / 4.2)
    const bloom = smooth(0, 1, (t - OPENING[i]) / 3.0) * FULLNESS[i]
    const ample = bloom / Math.max(FULLNESS[i], 0.3)
    const size = SIZE[i] * (0.004 + 0.6 * swell + 0.396 * ample)
    const tip = (i * NODES + NODES - 1) * 3
    const back = (i * NODES + NODES - 12) * 3
    const climb = v3.unit([paths[tip] - paths[back], paths[tip + 1] - paths[back + 1] + 1e-6, paths[tip + 2] - paths[back + 2]])
    const loose = v3.unit(v3.add(climb, v3.scale(FRONT, 0.75 * smooth(6.0, 10.5, t))))
    const look = v3.unit(v3.lerp(loose, DOME[i], hand))
    return { size, bloom, look, foot: [paths[tip], paths[tip + 1], paths[tip + 2]] }
  })
}

/** Turn a flower's local shape so that it looks along `look` (place). */
function frame(look) {
  const side = v3.unit(v3.cross(look, [0.05, 0.15, 1.0]))
  return [side, look, v3.cross(side, look)]
}
function put(out, o, x, y, z, bud, axes) {
  const s = bud.size
  for (let c = 0; c < 3; c++) out[o + c] = (x * axes[0][c] + y * axes[1][c] + z * axes[2][c]) * s + bud.foot[c]
}

/** Petals on a golden spiral; the outer ones let go first. */
function animateRoseBloom(out, o, bud, i, t) {
  const b = bud.bloom
  const axes = frame(bud.look)
  for (let p = 0; p < PETALS; p++) {
    const k = p / (PETALS - 1)
    const opening = smooth(0.0, 0.55, b - 0.45 * (1 - k))
    const lean = lerp(0.02, 0.98, k ** 1.5) * lerp(0.16, 1.0, opening)
    const cupRate = lerp(15.0, 4.6, k ** 0.8)
    for (let a = 0; a < 25; a++) {
      const s = lin(-1, 1, 25, a)
      const step = (lerp(0.98, 1.06, k) / 20) * (1 - 0.34 * Math.abs(s) ** 2.8)
      const around = GOLDEN * p + SPIN[i] + s * lerp(1.75, 0.86, k ** 0.7)
      const sinA = Math.sin(around)
      const cosA = Math.cos(around)
      let radius = 0
      let height = 0
      for (let c = 0; c < 20; c++) {
        const v = c / 19
        const cup = 1.45 * Math.exp(-v * cupRate)
        let curl = smooth(0.55, 1.0, v) * lerp(0.1, 1.75, k) * opening
        curl *= 0.55 + 0.75 * s * s
        const shut = 0.62 * smooth(0.25, 1.0, v) * Math.sqrt(k) * (1 - opening)
        const angle = lean + (1 - lean / 1.6) * cup + curl - shut
        radius += Math.sin(angle) * step
        height += Math.cos(angle) * step
        const wave = Math.sin(5 * s + 9 * k + 0.9 * t + SPIN[i]) * v * v * v * k
        let r = radius * (1 + 0.07 * s) + 0.026 * wave * b
        r += 0.12 * k * smooth(0, 0.3, v) * (1 - opening)
        const h = height + 0.034 * wave * b - 0.1 * k
        put(out, o, r * sinA, h, r * cosA, bud, axes)
        o += 4
      }
    }
  }
  return o
}

/** Five narrow blades that hold each rose from below. */
function makeSepals(out, o, bud, i) {
  const b = bud.bloom
  const axes = frame(bud.look)
  for (let n = 0; n < 5; n++) {
    const a = (n * 2 * Math.PI) / 5 + SPIN[i]
    for (let q = 0; q < 22; q++) {
      const u = q / 21
      const wide = 0.17 * Math.max(0, Math.sin(Math.PI * (0.16 + 0.84 * u))) ** 0.9
      const r = 0.05 + u * lerp(0.36, 0.56, b) * (1 - 0.35 * u * (1 - b))
      const y = -0.07 + 0.62 * u * (1 - b) - (0.1 * Math.sin(Math.PI * u) + 0.2 * u * u) * b
      for (let c = 0; c < 7; c++) {
        const s = lin(-1, 1, 7, c)
        put(out, o, r * Math.sin(a) + s * wide * Math.cos(a), y, r * Math.cos(a) - s * wide * Math.sin(a), bud, axes)
        o += 4
      }
    }
  }
  return o
}

/** Two sheets sweep round the stems and flare under the roses. */
function wrapPaper(out, base, t) {
  const around = smooth(11.3, 13.0, t)
  const rise = smooth(11.5, 13.3, t)
  const hidden = t < 11.3 ? 9 : 0 // not cut out yet
  let o = base * 4
  for (let layer = 0; layer < 2; layer++) {
    const half = Math.PI * lerp(0.02, 1.06 - 0.1 * layer, around)
    for (let i = 0; i < 120; i++) {
      const a = lin(-1, 1, 120, i)
      const turn = a * half + 0.5 * layer // 0 is the back
      const back = (1 + Math.cos(turn)) / 2
      const tooth = Math.abs((((turn * 1.27 + 0.4 * layer) % 1) + 1) % 1 - 0.5)
      let top = lerp(0.36, 1.4, back ** 0.8) - 0.1 * layer
      top += tooth * lerp(0.14, 0.4, back)
      const pleat = Math.sin(17 * turn + 3 * layer) + 0.5 * Math.sin(31 * turn)
      for (let j = 0; j < 36; j++) {
        const v = lin(-0.22, 1, 36, j)
        const h = v * top * lerp(0.03, 1.0, rise)
        let r = 0.115 + 0.98 * Math.max(h, 0) ** 0.74
        r += 0.42 * Math.max(-h, 0) ** 0.9 + 0.018 * (1 - layer)
        r *= 1 + 0.035 * pleat * smooth(0, 0.5, Math.abs(h)) + 0.02 * a
        r *= lerp(0.4, 1, smooth(0.0, 0.3, around))
        out[o] = -r * Math.sin(turn)
        out[o + 1] = WAIST[1] + h - hidden
        out[o + 2] = -0.8 * r * Math.cos(turn)
        o += 4
      }
    }
  }
}

/** A satin band goes round, then the bow is pulled tight. */
function tieRibbon(out, parts, t) {
  const band = lerp(0.01, 1.0, smooth(12.0, 13.0, t))
  const pull = lerp(0.004, 1.0, smooth(12.7, 13.8, t))
  const hidden = t < 12.0 ? 9 : 0
  const [belt, loops, tails, knot] = parts
  let o = belt.offset * 4
  for (let i = 0; i < 90; i++) {
    const a = lin(-1, 1, 90, i) * Math.PI * 1.02 * band
    for (let j = 0; j < 11; j++) {
      const v = lin(-1, 1, 11, j)
      const r = 0.165 + 0.01 * Math.cos(2.5 * v) + 0.004 * Math.sin(9 * a)
      out[o] = r * Math.sin(a)
      out[o + 1] = WAIST[1] + 0.062 * v - hidden
      out[o + 2] = 0.86 * r * Math.cos(a)
      o += 4
    }
  }
  makeBow(out, loops, tails, knot, pull, t, hidden)
}

/** Two loops, two falling tails and the knot between them. */
function makeBow(out, loops, tails, knot, pull, t, hidden) {
  const at = [WAIST[0], WAIST[1] - hidden, WAIST[2] + 0.175]
  let lo = loops.offset * 4
  let ta = tails.offset * 4
  for (const side of [-1, 1])
    for (let q = 0; q < 64; q++) {
      const u = q / 63
      const out_ = Math.sin(Math.PI * u) ** 0.8
      const wideLoop = 0.026 + 0.08 * Math.sin(Math.PI * u) ** 1.2
      const d = u * pull
      const flow = Math.sin(5.5 * d + side + 0.8 * t) * d
      const wideTail = 0.026 + 0.026 * smooth(0, 0.5, d)
      for (let j = 0; j < 11; j++) {
        const v = lin(-1, 1, 11, j)
        out[lo] = (side * 0.34 * out_ + 0.03 * v * out_) * pull + at[0]
        out[lo + 1] = (0.13 * out_ - 0.08 * Math.sin(2 * Math.PI * u) + wideLoop * v) * pull + at[1]
        out[lo + 2] = (0.12 * Math.cos(Math.PI * u) + 0.06 * out_ + 0.015 * Math.sin(6 * u + 2 * v)) * pull + at[2]
        lo += 4
        const notch = 0.06 * Math.abs(v) * smooth(0.85, 1.0, u)
        out[ta] = side * (0.05 + 0.24 * d) + 0.035 * flow + wideTail * v + at[0]
        out[ta + 1] = -(0.6 + 0.07 * side) * d - notch * pull + at[1]
        out[ta + 2] = 0.02 + 0.13 * d + 0.05 * flow + 0.02 * v * d + at[2]
        ta += 4
      }
    }
  const k = clip(pull * 3, 0.004, 1)
  ellipsoid(out, knot.offset, [0, 0, 0], [0.058 * k, 0.066 * k, 0.05 * k], 24, 16)
  for (let i = knot.offset; i < knot.offset + knot.count; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] += at[c]
}

// the soil's shape and each shoot's bump never change; only how far each has lifted
const SOIL = (() => {
  const ground = new Float64Array(130 * 80)
  const bumps = []
  for (let s = 0; s < COUNT; s++) {
    const foot = FIELD[s][0]
    const bump = []
    for (let k = 0; k < 130 * 80; k++) {
      const x = lin(-2.3, 2.3, 130, Math.floor(k / 80))
      const z = lin(2.35, -1.9, 80, k % 80)
      const d = (x - foot[0]) ** 2 + (z - foot[2]) ** 2
      const e = 0.045 * Math.exp(-d / 0.006)
      if (e > 1e-6) bump.push(k, e) // only where it lifts anything at all
    }
    bumps.push(bump)
  }
  for (let i = 0; i < 130; i++) {
    const x = lin(-2.3, 2.3, 130, i)
    for (let j = 0; j < 80; j++) {
      const z = lin(2.35, -1.9, 80, j)
      let y = 0.03 * Math.sin(5.1 * x + 1.3 * z) * Math.sin(4.3 * z + 0.8 * x)
      y += 0.02 * Math.sin(13 * x + 5 * z) * Math.sin(11 * z - 4 * x)
      y += 0.011 * Math.sin(31 * x - 9 * z) * Math.sin(27 * z + 11 * x)
      y += 0.1 * Math.exp(-((x / 0.75) ** 2) - (z / 0.5) ** 2) - 0.08
      ground[i * 80 + j] = y
    }
  }
  return { ground, bumps }
})()

/** Crumbly ground that lifts where a shoot comes through. */
function makeSoil(out, base, t) {
  let o = base * 4
  for (let i = 0; i < 130; i++)
    for (let j = 0; j < 80; j++) {
      out[o] = lin(-2.3, 2.3, 130, i)
      out[o + 1] = SOIL.ground[i * 80 + j]
      out[o + 2] = lin(2.35, -1.9, 80, j)
      o += 4
    }
  SOIL.bumps.forEach((bump, s) => {
    const lift = smooth(-0.7, 0.5, t - SPROUT[s])
    if (lift <= 0) return
    for (let k = 0; k < bump.length; k += 2) out[(base + bump[k]) * 4 + 1] += bump[k + 1] * lift
  })
}

/** A few loose petals cross the picture, rocking as they go. */
function fall(out, base, t) {
  let o = base * 4
  for (const [x, z, start, speed, k] of DRIFT) {
    const age = t - start
    const a = 1.3 * age + k
    const b = 0.9 * Math.sin(1.7 * age + k)
    const at = [x + 0.16 * Math.sin(1.7 * age + k), 4.6 - speed * age, z]
    for (let i = 0; i < 13; i++) {
      const s = lin(-1, 1, 13, i)
      for (let j = 0; j < 13; j++) {
        const v = j / 12
        const wide = 0.074 * Math.max(0, Math.sin(Math.PI * v ** 0.62 * 0.9 + 0.12)) ** 0.9
        let px = s * wide
        let py = 0.17 * (v - 0.5) - 0.02 * s * s * v
        let pz = 0.06 * s * s * (1 - 0.5 * v) - 0.1 * (v - 0.35) ** 2
        // row vector times the tip, then the spin
        const y1 = py * Math.cos(b) + pz * Math.sin(b)
        const z1 = -py * Math.sin(b) + pz * Math.cos(b)
        py = y1
        pz = z1
        const x2 = px * Math.cos(a) - pz * Math.sin(a)
        const z2 = px * Math.sin(a) + pz * Math.cos(a)
        px = x2
        pz = z2
        out[o] = px + at[0]
        out[o + 1] = py + at[1]
        out[o + 2] = pz + at[2]
        o += 4
      }
    }
  }
}

// ---- the parts -------------------------------------------------------------
const roseCount = (c) => KIND.filter((k) => k === c).length * PETALS
const PARTS = [
  ...COLOURS.map((name, c) => ({ name, material: name, n: roseCount(c), nu: 25, nv: 20, glyph: 0.0275, relief: 0.13, ramp: true, even: true, lift: name === 'crimson' ? 0.8 : 1 })),
  { name: 'sepals', material: 'leaf', n: COUNT * 5, nu: 22, nv: 7, glyph: 0.018, relief: 0.14, ramp: true, even: true },
  { name: 'stems', material: 'stem', n: COUNT, nu: NODES, nv: 12, glyph: 0.019, relief: 0.16, ramp: true, thin: true },
  { name: 'leaves', material: 'leaf', n: LEAVES.length, nu: 34, nv: 13, glyph: 0.023, relief: 0.15, ramp: true, even: true },
  { name: 'paper', material: 'paper', n: 2, nu: 120, nv: 36, glyph: 0.026, relief: 0.2, ramp: true, even: true },
  { name: 'belt', material: 'ribbon', n: 1, nu: 90, nv: 11, glyph: 0.018, relief: 0.22, ramp: true, even: true },
  { name: 'loops', material: 'ribbon', n: 2, nu: 64, nv: 11, glyph: 0.02, relief: 0.22, ramp: true, even: true },
  { name: 'tails', material: 'ribbon', n: 2, nu: 64, nv: 11, glyph: 0.019, relief: 0.22, ramp: true, even: true },
  { name: 'knot', material: 'ribbon', n: 1, nu: 24, nv: 16, glyph: 0.017, relief: 0.22, ramp: true },
  { name: 'loose', material: 'blush', n: LOOSE, nu: 13, nv: 13, glyph: 0.017, relief: 0.14, ramp: true, even: true },
  { name: 'soil', material: 'soil', n: 1, nu: 130, nv: 80, glyph: 0.036, relief: 0.1, ramp: true, even: true },
]
const VERTICES = layoutParts(PARTS)
const part = Object.fromEntries(PARTS.map((p) => [p.name, p]))
const PALETTE = {
  blush: [[0.24, 0.08, 0.14], [0.84, 0.42, 0.52], [1.0, 0.81, 0.84]],
  pink: [[0.21, 0.03, 0.1], [0.7, 0.14, 0.34], [0.98, 0.5, 0.65]],
  pearl: [[0.22, 0.13, 0.17], [0.82, 0.62, 0.66], [1.0, 0.97, 0.94]],
  crimson: [[0.13, 0.0, 0.03], [0.38, 0.01, 0.06], [0.76, 0.08, 0.15]],
  stem: [[0.04, 0.08, 0.06], [0.22, 0.38, 0.25], [0.62, 0.78, 0.58]],
  leaf: [[0.03, 0.08, 0.06], [0.12, 0.32, 0.2], [0.48, 0.7, 0.5]],
  paper: [[0.2, 0.11, 0.15], [0.64, 0.45, 0.5], [0.98, 0.87, 0.86]],
  ribbon: [[0.13, 0.0, 0.03], [0.34, 0.02, 0.08], [0.78, 0.28, 0.34]],
  soil: [[0.07, 0.04, 0.05], [0.2, 0.12, 0.12], [0.46, 0.32, 0.3]],
}

/** Everything that is visible at one instant. */
function renderAsciiBouquet(out, t) {
  makeSoil(out, part.soil.offset, t)
  fall(out, part.loose.offset, t)
  const paths = growStems(out, part.stems.offset, t)
  generateLeaves(out, part.leaves.offset, t, paths)
  // each rose on its stem, sorted by colour
  const buds = createRoseBud(t, paths)
  const at = COLOURS.map((name) => part[name].offset * 4)
  let sepal = part.sepals.offset * 4
  buds.forEach((bud, i) => {
    at[KIND[i]] = animateRoseBloom(out, at[KIND[i]], bud, i, t)
    sepal = makeSepals(out, sepal, bud, i)
  })
  wrapPaper(out, part.paper.offset, t)
  tieRibbon(out, [part.belt, part.loops, part.tails, part.knot], t)
  return out
}

/** Deep at the heart, pale on the lip of each petal. */
function generateAsciiPetals(out, p) {
  const base = { pearl: 0.5, blush: 0.26 }[p.name] ?? 0.08
  for (let sheet = 0; sheet < p.n; sheet++) {
    const k = (sheet % PETALS) / (PETALS - 1)
    for (let a = 0; a < p.nu; a++) {
      const s = lin(-1, 1, p.nu, a)
      const side = smooth(0.75, 1.0, Math.abs(s))
      for (let b = 0; b < p.nv; b++) {
        const v = b / (p.nv - 1)
        const lip = smooth(0.78, 1.0, v) + 0.4 * side
        const vein = 0.1 * Math.cos(9 * Math.PI * s) * smooth(1.0, 0.3, v)
        out[p.offset + (sheet * p.nu + a) * p.nv + b] = base + 0.42 * k * v + 0.5 * lip + vein
      }
    }
  }
}

function tones() {
  const out = new Float32Array(VERTICES)
  const flat = { stems: 0.45, sepals: 0.45, loose: 0.45, knot: 0.4 }
  for (const p of PARTS) out.fill(flat[p.name] ?? 0.3, p.offset, p.offset + p.count)
  for (const name of COLOURS) generateAsciiPetals(out, part[name])
  const across = (p, f) => {
    for (let i = 0; i < p.count; i++) out[p.offset + i] += f(i % p.nv)
  }
  across(part.leaves, (b) => 0.45 * Math.exp(-((lin(-1, 1, 13, b) / 0.16) ** 2)))
  for (const name of ['belt', 'loops', 'tails']) across(part[name], (b) => 0.55 * smooth(0.72, 0.95, Math.abs(lin(-1, 1, 11, b))))
  across(part.paper, (b) => {
    const v = lin(-0.22, 1, 36, b)
    return 0.15 + 0.5 * smooth(0.9, 1.0, v) - 0.4 * smooth(0.02, -0.05, v)
  })
  const rng = random(2)
  for (let i = 0; i < part.soil.count; i++) out[part.soil.offset + i] = rng.random() ** 2
  for (let i = 0; i < VERTICES; i++) out[i] = clip(out[i], 0, 1)
  return out
}

/** The ground fades into the dark away from the flowers (finish, for what never moves). */
function staticGain(text, rest) {
  const gain = new Float32Array(text.count).fill(1)
  const soil = PARTS.indexOf(part.soil)
  for (let i = 0; i < text.count; i++) {
    if (text.part[i] !== soil) continue
    let x = 0
    let z = 0
    for (let q = 0; q < 4; q++) {
      const c = text.corner[i * 4 + q] * 4
      x += rest[c] * text.weight[i * 4 + q]
      z += rest[c + 2] * text.weight[i * 4 + q]
    }
    gain[i] = Math.exp(-((x / 1.15) ** 2) - ((z - 0.3) / 1.25) ** 2)
  }
  return gain
}

/** Everything the engine needs to bring the bouquet to life. */
export default function build() {
  return {
    parts: PARTS,
    vertices: VERTICES,
    palette: () => PARTS.map((p) => PALETTE[p.material]),
    lights: { key: [-0.4, 0.62, 0.95], keyGain: 0.98, ambient: 0.27, rim: 0.3, through: 0.34, span: 3.0 },
    lightTarget: [0, 1.53, 0],
    fill: 0.12,
    formed: true,
    duration: 15,
    restTime: 15, // characters are laid on the finished bouquet
    sparkle: 0,
    hollow: 0.45, // small flowers, small shadows
    drift: { share: 0 },
    nearTint: true, // characters keep the scale of the surface they live on
    restRows: ['leaves', 'sepals', 'loops'], // rows that converge
    cues: [
      [-0.6, bouquetSource, 'growStems'],
      [2.4, bouquetSource, 'generateLeaves'],
      [5.2, bouquetSource, 'createRoseBud'],
      [6.8, bouquetSource, 'animateRoseBloom'],
      [9.4, bouquetSource, 'generateAsciiPetals'],
      [10.8, bouquetSource, 'assembleBouquet'],
      [12.0, bouquetSource, 'tieRibbon'],
      [13.6, bouquetSource, 'renderAsciiBouquet'],
    ],
    pose: renderAsciiBouquet,
    poseHz: 30,
    births: () => new Float32Array(VERTICES).fill(-9),
    tones,
    staticGain,
    // standing on the moonlit ground, turning a little each way
    place: { scale: 1.45, ground: -0.06, tilt: 0, sway: 0.24, head: 2.2, hit: 1.5 },
    burstAt: 13.8,
  }
}
