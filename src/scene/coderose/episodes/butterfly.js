// FORM//FLUX 02: a swallowtail that flies on its own source.
// A port of FORM//FLUX's episodes/butterfly.py (https://github.com/Sxnjiq/formflux, MIT,
// see ../LICENSE-formflux.txt).
import { ellipsoid, layoutParts, lerp, lin, pchip, smooth, tubes } from '../engine/math'
import shaderSource from '../engine/shaders.js?raw'
import sculptureSource from '../engine/Sculpture.jsx?raw'
import typesetSource from '../engine/typeset.js?raw'
import butterflySource from './butterfly.js?raw'

// wing outlines: angle from the body (degrees), reach
const FORE = [[-14, 0.84], [2, 0.98], [18, 1.1], [32, 1.3], [43, 1.58], [49, 1.62], [56, 1.44], [66, 1.12]]
const HIND = [[-88, 0.6], [-76, 0.92], [-68, 1.22], [-63, 1.44], [-58, 1.2], [-46, 1.0], [-28, 1.02], [-8, 0.98], [10, 0.84]]
const NU = 96
const NV = 40
const RAD = Math.PI / 180

/** Flat wing: arcs of text fanning out from the shoulder. */
function wingShape(outline) {
  const curve = pchip(outline.map(([d]) => d * RAD), outline.map(([, r]) => r))
  const wing = new Float64Array(NU * NV * 2) // x, y per point
  const from = outline[0][0] * RAD
  const to = outline[outline.length - 1][0] * RAD
  for (let i = 0; i < NU; i++) {
    const a = lin(from, to, NU, i)
    const reach = curve(a)
    for (let j = 0; j < NV; j++) {
      const v = lin(0.1, 1.0, NV, j)
      const scallop = 0.018 * Math.abs(Math.sin(9 * a)) * v ** 6
      const r = reach * v - scallop
      wing[(i * NV + j) * 2] = r * Math.cos(a)
      wing[(i * NV + j) * 2 + 1] = r * Math.sin(a)
    }
  }
  return wing
}

/** Hinge a wing on the body; its tip follows the root late. Writes left then right. */
function flap(out, base, wing, beat, lag, t, power, dz = 0) {
  const phase = 2 * Math.PI * beat * t
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const x = wing[(i * NV + j) * 2]
      const y = wing[(i * NV + j) * 2 + 1]
      const delay = lag * x + 0.1 * Math.abs(y)
      const stroke = Math.sin(phase - delay)
      const angle = 0.3 + power * (0.62 * stroke + 0.1)
      const bow = 0.1 * x * x * power * Math.cos(phase - delay)
      const rx = x * Math.cos(angle) + 0.05
      const rz = x * Math.sin(angle) - bow + dz
      // right wing, then its mirror image (reversed along u) on the left
      const right = (base + NU * NV + i * NV + j) * 4
      const left = (base + (NU - 1 - i) * NV + j) * 4
      out[right] = rx
      out[right + 1] = y
      out[right + 2] = rz
      out[left] = -rx
      out[left + 1] = y
      out[left + 2] = rz
    }
}

/** Abdomen, thorax and head, each a closed ellipsoid. */
function makeBody(out, base) {
  ellipsoid(out, base, [0, -0.42, 0.0], [0.066, 0.46, 0.066])
  ellipsoid(out, base + 960, [0, 0.1, 0.02], [0.098, 0.23, 0.095])
  ellipsoid(out, base + 1920, [0, 0.38, 0.03], [0.074, 0.08, 0.074])
}

/** Two thin curved tubes ending in a club. */
function makeAntennae(out, base, t) {
  const paths = new Float64Array(2 * 50 * 3)
  const thick = new Float64Array(50)
  for (let i = 0; i < 50; i++) {
    const u = i / 49
    const wave = 0.03 * Math.sin(2.1 * t + 3 * u) * u
    const x = 0.03 + 0.42 * u ** 1.4 + wave
    const y = 0.43 + 0.66 * u - 0.1 * u * u
    const z = 0.05 + 0.2 * u
    paths.set([-x, y, z], i * 3)
    paths.set([x, y, z], 150 + i * 3)
    thick[i] = 0.011 + 0.02 * smooth(0.86, 0.95, u)
  }
  tubes(out, base, paths, 50, 8, (p, i) => thick[i], null)
}

/** Cyan field, pale veins, black margin with bright spots. */
function wingPattern(cells, spots, seed) {
  const tone = new Float32Array(NU * NV)
  for (let i = 0; i < NU; i++) {
    const a = i / (NU - 1)
    for (let j = 0; j < NV; j++) {
      const v = j / (NV - 1)
      const wobble = 0.1 * Math.sin(4 * v + seed)
      const vein = Math.abs((((a * cells + wobble) % 1) + 1) % 1 - 0.5)
      let t = 0.62 - 0.55 * smooth(0.15, 0.75, v)
      t += 0.75 * smooth(0.1, 0.03, vein) * smooth(0, 0.2, v)
      t = lerp(t, -0.78, smooth(0.7, 0.78, v))
      const dot = Math.hypot((((a * spots) % 1) - 0.5) * 1.1, (v - 0.87) * 7.5)
      tone[i * NV + j] = lerp(t, 1.0, smooth(0.42, 0.3, dot))
    }
  }
  return tone
}

const PARTS = [
  { name: 'fore', material: 'wing', n: 2, nu: NU, nv: NV, glyph: 0.029 },
  { name: 'hind', material: 'wing', n: 2, nu: NU, nv: NV, glyph: 0.029 },
  { name: 'body', material: 'gold', n: 3, nu: 40, nv: 24, glyph: 0.028 },
  { name: 'antennae', material: 'gold', n: 2, nu: 50, nv: 8, glyph: 0.024, lift: 1.4 },
]
const VERTICES = layoutParts(PARTS)
const PALETTE = {
  wing: [[0.0, 0.07, 0.26], [0.0, 0.34, 1.0], [0.42, 0.93, 1.0]],
  gold: [[0.22, 0.1, 0.0], [0.95, 0.55, 0.12], [1.0, 0.86, 0.52]],
}
const FORE_WING = wingShape(FORE)
const HIND_WING = wingShape(HIND)

/** Wings beat, the body answers by bobbing. */
function pose(out, t) {
  const power = smooth(4.2, 6.4, t)
  const beat = 0.85
  const [fore, hind, body, antennae] = PARTS
  flap(out, fore.offset, FORE_WING, beat, 0.55, t, power)
  flap(out, hind.offset, HIND_WING, beat, 0.75, t - 0.05, power, -0.03)
  makeBody(out, body.offset)
  makeAntennae(out, antennae.offset, t)
  const bob = -0.09 * power * Math.sin(2 * Math.PI * beat * t - 0.4)
  const roll = 0.1 * Math.sin(0.7 * t) - 0.12
  const cx = Math.cos(-0.42)
  const sx = Math.sin(-0.42)
  const cz = Math.cos(roll)
  const sz = Math.sin(roll)
  const shift = 0.05 * Math.sin(0.8 * t)
  for (let i = 0; i < VERTICES; i++) {
    const o = i * 4
    const x = out[o]
    let y = out[o + 1]
    let z = out[o + 2]
    // rotate about x, then about z, then drift and bob
    const y1 = cx * y - sx * z
    z = sx * y + cx * z
    y = y1
    out[o] = cz * x - sz * y + shift
    out[o + 1] = sz * x + cz * y + bob
    out[o + 2] = z
  }
  return out
}

function births() {
  const out = new Float32Array(VERTICES)
  const [fore, hind, body, antennae] = PARTS
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? 0.25 : 0
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const a = i / (NU - 1)
        const v = j / (NV - 1)
        out[fore.offset + (s * NU + i) * NV + j] = 1.3 + 2.6 * v + 0.5 * a + side
        out[hind.offset + (s * NU + i) * NV + j] = 1.9 + 2.6 * v + 0.5 * (1 - a) + side
      }
  }
  const order = [-0.9, -0.5, 0.0]
  for (let k = 0; k < 3; k++) for (let i = 0; i < 40; i++) for (let j = 0; j < 24; j++) out[body.offset + (k * 40 + i) * 24 + j] = order[k] + 0.9 * (j / 23)
  for (let k = 0; k < 2; k++) for (let i = 0; i < 50; i++) for (let j = 0; j < 8; j++) out[antennae.offset + (k * 50 + i) * 8 + j] = 0.7 + 0.9 * (i / 49)
  return out
}

function tones() {
  const out = new Float32Array(VERTICES)
  const [fore, hind, body, antennae] = PARTS
  for (const [part, pattern] of [
    [fore, wingPattern(8, 9, 0)],
    [hind, wingPattern(7, 8, 2)],
  ])
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        out[part.offset + (NU - 1 - i) * NV + j] = pattern[i * NV + j] // left: mirrored
        out[part.offset + (NU + i) * NV + j] = pattern[i * NV + j]
      }
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 40; i++)
      for (let j = 0; j < 24; j++) out[body.offset + (k * 40 + i) * 24 + j] = Math.sin((j / 23) * 40) * 0.5 + 0.4
  out.fill(0.7, antennae.offset, antennae.offset + antennae.count)
  return out
}

/** Everything the engine needs to bring the butterfly to life. */
export default function build() {
  return {
    parts: PARTS,
    vertices: VERTICES,
    palette: () => PARTS.map((p) => PALETTE[p.material]),
    lights: { key: [-0.35, 0.75, 0.95], ambient: 0.42, through: 0.6 },
    lightTarget: [0, 0, 0],
    fill: 0.13,
    restTime: 0,
    drift: { from: 8.8, until: 10.4, share: 0.16 },
    cues: [
      [0.0, butterflySource, 'makeBody'],
      [1.0, butterflySource, 'makeAntennae'],
      [2.0, butterflySource, 'wingShape'],
      [3.8, butterflySource, 'wingPattern'],
      [5.4, butterflySource, 'flap'],
      [8.6, shaderSource, 'drift'],
      [10.4, typesetSource, 'typeset'],
      [12.8, sculptureSource, 'renderFrame'],
    ],
    pose,
    births,
    tones,
    // hovers above the ground where the rose would bloom, turning a little each way
    place: { scale: 1.05, hover: -0.25, tilt: 0, sway: 0.45, head: 0, hit: 1.5 },
    burstAt: 6.4,
  }
}
