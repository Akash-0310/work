// Lay lines of text over real 3D surfaces: a port of FORM//FLUX's engine/sampling.py
// and engine/geometry.py curvature() (https://github.com/Sxnjiq/formflux, MIT).
import { PARTS, smooth } from './roseShape'

const ADVANCE = 0.66 // character width / height
const LEADING = 0.86 // row pitch / height

/** np.interp: piecewise-linear lookup of x in increasing xp, clamped at the ends. */
function interp(x, xp, fp) {
  const n = xp.length
  if (x <= xp[0]) return fp[0]
  if (x >= xp[n - 1]) return fp[n - 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xp[mid] <= x) lo = mid
    else hi = mid
  }
  const d = xp[hi] - xp[lo]
  return d > 0 ? fp[lo] + ((fp[hi] - fp[lo]) * (x - xp[lo])) / d : fp[hi]
}

/** One sheet of a part as a lookup: point (a, b) -> [x, y, z]. */
function sheetOf(P, part, k) {
  const { nu, nv } = part
  const base = part.offset + k * nu * nv
  const at = (a, b) => (base + a * nv + b) * 4
  return { nu, nv, base, x: (a, b) => P[at(a, b)], y: (a, b) => P[at(a, b) + 1], z: (a, b) => P[at(a, b) + 2] }
}

const dist = (S, a1, b1, a2, b2) => Math.hypot(S.x(a1, b1) - S.x(a2, b2), S.y(a1, b1) - S.y(a2, b2), S.z(a1, b1) - S.z(a2, b2))

/** How fast the normal turns per unit of length, per vertex (np.gradient based). */
function curvature(S) {
  const { nu, nv } = S
  const N = new Float64Array(nu * nv * 3)
  const grad = (a, b, axis, f) => {
    // central differences inside, one-sided at the edges, like np.gradient
    const n = axis === 0 ? nu : nv
    const i = axis === 0 ? a : b
    const lo = i === 0 ? 0 : i - 1
    const hi = i === n - 1 ? n - 1 : i + 1
    const A = axis === 0 ? [lo, b] : [a, lo]
    const B = axis === 0 ? [hi, b] : [a, hi]
    return [0, 1, 2].map((c) => (f(B[0], B[1], c) - f(A[0], A[1], c)) / (hi - lo))
  }
  const P = (a, b, c) => (c === 0 ? S.x(a, b) : c === 1 ? S.y(a, b) : S.z(a, b))
  for (let a = 0; a < nu; a++)
    for (let b = 0; b < nv; b++) {
      const du = grad(a, b, 0, P)
      const dv = grad(a, b, 1, P)
      let nx = du[1] * dv[2] - du[2] * dv[1]
      let ny = du[2] * dv[0] - du[0] * dv[2]
      let nz = du[0] * dv[1] - du[1] * dv[0]
      const l = Math.max(Math.hypot(nx, ny, nz), 1e-9)
      const o = (a * nv + b) * 3
      N[o] = nx / l
      N[o + 1] = ny / l
      N[o + 2] = nz / l
    }
  const Nf = (a, b, c) => N[(a * nv + b) * 3 + c]
  const bend = new Float64Array(nu * nv)
  for (let a = 0; a < nu; a++)
    for (let b = 0; b < nv; b++) {
      let sum = 0
      for (const axis of [0, 1]) {
        const dn = Math.hypot(...grad(a, b, axis, Nf))
        const dp = Math.hypot(...grad(a, b, axis, P))
        sum += dn / Math.max(dp, 1e-3)
      }
      bend[a * nv + b] = sum
    }
  return bend
}

/** Typeset one curved sheet; returns parallel arrays u, v, scale, row (sampling.lay_text). */
function layText(S, size, density, bend) {
  const { nu, nv } = S
  const gridU = Array.from({ length: nu }, (_, i) => i)
  const gridV = Array.from({ length: nv }, (_, i) => i)
  // arc length along v: how many rows fit on this sheet?
  const step = [] // step[a][b] for b < nv-1
  for (let a = 0; a < nu; a++) {
    const row = new Float64Array(nv - 1)
    for (let b = 0; b < nv - 1; b++) row[b] = dist(S, a, b, a, b + 1)
    step.push(row)
  }
  const rise = new Float64Array(nv)
  for (let b = 0; b < nv - 1; b++) {
    let m = 0
    for (let a = 0; a < nu; a++) m = Math.max(m, step[a][b])
    rise[b + 1] = rise[b] + m
  }
  const total = rise[nv - 1]
  const rows = Math.max(Math.floor((total * density) / (size * LEADING)), 2)
  // how many rows really fit below each point, column by column
  const fit = []
  for (let a = 0; a < nu; a++) {
    const f = new Float64Array(nv)
    for (let b = 1; b < nv; b++) f[b] = f[b - 1] + step[a][b - 1]
    for (let b = 0; b < nv; b++) f[b] *= density / (size * LEADING)
    fit.push(f)
  }
  let below = new Float64Array(nu)
  const out = { u: [], v: [], scale: [], row: [] }
  for (let row = 0; row < rows; row++) {
    const height = ((row + 0.5) / rows) * total
    const v = interp(height, rise, gridV)
    const j = Math.min(Math.floor(v), nv - 2)
    const f = v - j
    const lx = (a) => S.x(a, j) * (1 - f) + S.x(a, j + 1) * f
    const ly = (a) => S.y(a, j) * (1 - f) + S.y(a, j + 1) * f
    const lz = (a) => S.z(a, j) * (1 - f) + S.z(a, j + 1) * f
    // tight curves receive more, smaller characters
    const pack = gridU.map((a) => density * (1 + 0.35 * smooth(2, 14, bend[a * nv + j])))
    const walk = new Float64Array(nu)
    for (let a = 1; a < nu; a++) {
      const run = Math.hypot(lx(a) - lx(a - 1), ly(a) - ly(a - 1), lz(a) - lz(a - 1))
      walk[a] = walk[a - 1] + (run * (pack[a] + pack[a - 1])) / 2
    }
    const count = Math.floor(walk[nu - 1] / (size * ADVANCE))
    if (count < 1) continue
    // where the sheet narrows, skip rows instead of overlapping
    const here = gridU.map((a) => fit[a][j] * (1 - f) + fit[a][j + 1] * f + 0.5)
    for (let c = 0; c < count; c++) {
      const at = ((c + 0.5) / count) * walk[nu - 1]
      const u = interp(at, walk, gridU)
      const room = Math.floor(interp(u, gridU, here))
      if (!(room > Math.floor(interp(u, gridU, below)))) continue
      out.u.push(u)
      out.v.push(v)
      out.scale.push(size / interp(u, gridU, pack))
      out.row.push(row)
    }
    below = here
  }
  return out
}

/**
 * All characters of the sculpture, bound to (sheet, u, v): sampling.Typeset.
 * `rest` is the pose the characters are laid on; births/tones are per vertex.
 */
export function typeset(rest, births, tones) {
  const ch = { u: [], v: [], scale: [], row: [], base: [], nv: [], part: [] }
  let rowBase = 0
  PARTS.forEach((part, index) => {
    for (let k = 0; k < part.n; k++) {
      const S = sheetOf(rest, part, k)
      const t = layText(S, part.glyph, 1, curvature(S))
      if (!t.u.length) continue
      let maxRow = 0
      for (let i = 0; i < t.u.length; i++) {
        ch.u.push(t.u[i])
        ch.v.push(t.v[i])
        ch.scale.push(t.scale[i])
        ch.row.push(t.row[i] + rowBase)
        ch.base.push(S.base)
        ch.nv.push(part.nv)
        ch.part.push(index)
        maxRow = Math.max(maxRow, t.row[i])
      }
      rowBase += maxRow + 1
    }
  })
  const count = ch.u.length
  const corner = new Float32Array(count * 4)
  const weight = new Float32Array(count * 4)
  const birth = new Float32Array(count)
  const tone = new Float32Array(count)
  const column = new Int32Array(count)
  const rowStart = []
  for (let i = 0; i < count; i++) {
    const nv = ch.nv[i]
    const part = PARTS[ch.part[i]]
    // keep the 2x2 cell inside the sheet; the fraction absorbs the difference
    const iu = Math.min(Math.floor(ch.u[i]), part.nu - 2)
    const iv = Math.min(Math.floor(ch.v[i]), nv - 2)
    const fu = ch.u[i] - iu
    const fv = ch.v[i] - iv
    const c = ch.base[i] + iu * nv + iv
    corner.set([c, c + 1, c + nv, c + nv + 1], i * 4)
    const w = [(1 - fu) * (1 - fv), (1 - fu) * fv, fu * (1 - fv), fu * fv]
    weight.set(w, i * 4)
    let bth = 0
    let tn = 0
    for (let q = 0; q < 4; q++) {
      bth += births[corner[i * 4 + q]] * w[q]
      tn += tones[corner[i * 4 + q]] * w[q]
    }
    birth[i] = bth
    tone[i] = tn
    if (i === 0 || ch.row[i] !== ch.row[i - 1]) rowStart.push(i)
    column[i] = i - rowStart[rowStart.length - 1]
  }
  return { count, corner, weight, birth, tone, column, rowStart, row: ch.row, scale: Float32Array.from(ch.scale), part: Int32Array.from(ch.part) }
}
