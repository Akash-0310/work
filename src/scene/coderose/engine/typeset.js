// Lay lines of text over real 3D surfaces: a port of FORM//FLUX's engine/sampling.py
// and geometry.curvature() (https://github.com/Sxnjiq/formflux, MIT).
// A sheet is nu x nv points; axis u is the direction text runs, axis v stacks rows.
import { smooth } from './math'

const ADVANCE = 0.66 // character width / height
const LEADING = 0.86 // row pitch / height

/** np.interp: piecewise-linear lookup of x in increasing xp, clamped at the ends. */
function interp(x, xp, fp, n = xp.length) {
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

/** One sheet, copied out of the flat pose as x, y, z rows. */
function sheetOf(P, base, nu, nv) {
  const S = new Float64Array(nu * nv * 3)
  for (let i = 0; i < nu * nv; i++) {
    S[i * 3] = P[(base + i) * 4]
    S[i * 3 + 1] = P[(base + i) * 4 + 1]
    S[i * 3 + 2] = P[(base + i) * 4 + 2]
  }
  return S
}

/** How fast the normal turns per unit of length, per vertex. */
function curvature(S, nu, nv) {
  const N = new Float64Array(nu * nv * 3)
  const at = (a, b) => (a * nv + b) * 3
  // np.gradient: central inside, one-sided at the ends
  const grad = (F, a, b, axis, c) => {
    if (axis === 0) {
      const lo = a === 0 ? 0 : a - 1
      const hi = a === nu - 1 ? nu - 1 : a + 1
      return (F[at(hi, b) + c] - F[at(lo, b) + c]) / (hi - lo || 1)
    }
    const lo = b === 0 ? 0 : b - 1
    const hi = b === nv - 1 ? nv - 1 : b + 1
    return (F[at(a, hi) + c] - F[at(a, lo) + c]) / (hi - lo || 1)
  }
  for (let a = 0; a < nu; a++)
    for (let b = 0; b < nv; b++) {
      const ux = grad(S, a, b, 0, 0)
      const uy = grad(S, a, b, 0, 1)
      const uz = grad(S, a, b, 0, 2)
      const vx = grad(S, a, b, 1, 0)
      const vy = grad(S, a, b, 1, 1)
      const vz = grad(S, a, b, 1, 2)
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const l = Math.max(Math.hypot(nx, ny, nz), 1e-9)
      const o = at(a, b)
      N[o] = nx / l
      N[o + 1] = ny / l
      N[o + 2] = nz / l
    }
  const bend = new Float64Array(nu * nv)
  for (let a = 0; a < nu; a++)
    for (let b = 0; b < nv; b++) {
      let sum = 0
      for (let axis = 0; axis < 2; axis++) {
        const dn = Math.hypot(grad(N, a, b, axis, 0), grad(N, a, b, axis, 1), grad(N, a, b, axis, 2))
        const dp = Math.hypot(grad(S, a, b, axis, 0), grad(S, a, b, axis, 1), grad(S, a, b, axis, 2))
        sum += dn / Math.max(dp, 1e-3)
      }
      bend[a * nv + b] = sum
    }
  return bend
}

const dist = (S, i, j) => Math.hypot(S[i] - S[j], S[i + 1] - S[j + 1], S[i + 2] - S[j + 2])

/** Typeset one curved sheet; pushes [u, v, scale, row] (sampling.lay_text). */
function layText(S, nu, nv, size, density, bend, thin, out) {
  const at = (a, b) => (a * nv + b) * 3
  const gridU = Float64Array.from({ length: nu }, (_, i) => i)
  const gridV = Float64Array.from({ length: nv }, (_, i) => i)
  // arc length along v: how many rows fit on this sheet?
  const step = new Float64Array(nu * (nv - 1))
  for (let a = 0; a < nu; a++) for (let b = 0; b < nv - 1; b++) step[a * (nv - 1) + b] = dist(S, at(a, b), at(a, b + 1))
  const rise = new Float64Array(nv)
  for (let b = 0; b < nv - 1; b++) {
    let m = 0
    for (let a = 0; a < nu; a++) m = Math.max(m, step[a * (nv - 1) + b])
    rise[b + 1] = rise[b] + m
  }
  const total = rise[nv - 1]
  const rows = Math.max(Math.floor((total * density) / (size * LEADING)), 2)
  // how many rows really fit below each point, column by column
  const fit = new Float64Array(nu * nv)
  let most = 0
  for (let a = 0; a < nu; a++) {
    for (let b = 1; b < nv; b++) fit[a * nv + b] = fit[a * nv + b - 1] + step[a * (nv - 1) + b - 1]
    for (let b = 0; b < nv; b++) {
      fit[a * nv + b] *= density / (size * LEADING)
      most = Math.max(most, fit[a * nv + b])
    }
  }
  if (thin) {
    const k = Math.max(rows / Math.max(most, 1e-6), 1)
    for (let i = 0; i < fit.length; i++) fit[i] *= k
  }
  let below = new Float64Array(nu)
  const here = new Float64Array(nu)
  const pack = new Float64Array(nu)
  const walk = new Float64Array(nu)
  for (let row = 0; row < rows; row++) {
    const v = interp(((row + 0.5) / rows) * total, rise, gridV)
    const j = Math.min(Math.floor(v), nv - 2)
    const f = v - j
    // tight curves receive more, smaller characters
    for (let a = 0; a < nu; a++) pack[a] = density * (1 + 0.35 * smooth(2, 14, bend[a * nv + j]))
    let px = 0
    let py = 0
    let pz = 0
    for (let a = 0; a < nu; a++) {
      const p = at(a, j)
      const q = at(a, j + 1)
      const x = S[p] * (1 - f) + S[q] * f
      const y = S[p + 1] * (1 - f) + S[q + 1] * f
      const z = S[p + 2] * (1 - f) + S[q + 2] * f
      walk[a] = a === 0 ? 0 : walk[a - 1] + (Math.hypot(x - px, y - py, z - pz) * (pack[a] + pack[a - 1])) / 2
      px = x
      py = y
      pz = z
    }
    const count = Math.floor(walk[nu - 1] / (size * ADVANCE))
    if (count < 1) continue
    // where the sheet narrows, skip rows instead of overlapping
    for (let a = 0; a < nu; a++) here[a] = fit[a * nv + j] * (1 - f) + fit[a * nv + j + 1] * f + 0.5
    for (let c = 0; c < count; c++) {
      const u = interp(((c + 0.5) / count) * walk[nu - 1], walk, gridU)
      const room = Math.floor(interp(u, gridU, here))
      if (!(room > Math.floor(interp(u, gridU, below)))) continue
      out.push(u, v, size / interp(u, gridU, pack), row)
    }
    below = Float64Array.from(here)
  }
}

/** Evenly spaced rows, each as long as the sheet is wide there (sampling.lay_rows). */
function layRows(S, nu, nv, size, density, out) {
  const at = (a, b) => (a * nv + b) * 3
  const mid = nu >> 1
  const rise = new Float64Array(nv)
  for (let b = 1; b < nv; b++) rise[b] = rise[b - 1] + dist(S, at(mid, b - 1), at(mid, b))
  const gridV = Float64Array.from({ length: nv }, (_, i) => i)
  const gridU = Float64Array.from({ length: nu }, (_, i) => i)
  const total = rise[nv - 1]
  const rows = Math.max(Math.floor((total * density) / (size * LEADING)), 2)
  const walk = new Float64Array(nu)
  for (let row = 0; row < rows; row++) {
    const v = interp(((row + 0.5) / rows) * total, rise, gridV)
    const j = Math.min(Math.floor(v), nv - 2)
    const f = v - j
    let px = 0
    let py = 0
    let pz = 0
    for (let a = 0; a < nu; a++) {
      const p = at(a, j)
      const q = at(a, j + 1)
      const x = S[p] * (1 - f) + S[q] * f
      const y = S[p + 1] * (1 - f) + S[q + 1] * f
      const z = S[p + 2] * (1 - f) + S[q + 2] * f
      walk[a] = a === 0 ? 0 : walk[a - 1] + Math.hypot(x - px, y - py, z - pz)
      px = x
      py = y
      pz = z
    }
    const count = Math.max(Math.floor((walk[nu - 1] * density) / (size * ADVANCE)), 1)
    for (let c = 0; c < count; c++) out.push(interp(((c + 0.5) / count) * walk[nu - 1], walk, gridU), v, size / density, row)
  }
}

/**
 * All characters of a sculpture, bound to (sheet, u, v): sampling.Typeset.
 * `rest` is the flat pose the characters are laid on; births and tones are per vertex.
 */
export function typeset(parts, rest, births, tones) {
  const u = []
  const v = []
  const scale = []
  const row = []
  const base = []
  const nvs = []
  const nus = []
  const part = []
  let rowBase = 0
  parts.forEach((p, index) => {
    if (p.skip) return
    if (p.single) {
      // one character in the middle of each small sheet
      const mid = p.nu >> 1
      for (let k = 0; k < p.n; k++) {
        const b = p.offset + k * p.nu * p.nv
        const lo = (b + mid * p.nv) * 4
        const hi = (b + mid * p.nv + p.nv - 1) * 4
        u.push((p.nu - 1) / 2)
        v.push((p.nv - 1) / 2)
        scale.push(Math.hypot(rest[hi] - rest[lo], rest[hi + 1] - rest[lo + 1], rest[hi + 2] - rest[lo + 2]))
        row.push(rowBase + Math.floor(k / 48))
        base.push(b)
        nvs.push(p.nv)
        nus.push(p.nu)
        part.push(index)
      }
      rowBase += Math.floor((p.n - 1) / 48) + 1
      return
    }
    for (let k = 0; k < p.n; k++) {
      const b = p.offset + k * p.nu * p.nv
      const S = sheetOf(rest, b, p.nu, p.nv)
      const out = []
      if (p.even) layRows(S, p.nu, p.nv, p.glyph, p.density ?? 1, out)
      else layText(S, p.nu, p.nv, p.glyph, p.density ?? 1, curvature(S, p.nu, p.nv), p.thin, out)
      if (!out.length) continue
      let top = 0
      for (let i = 0; i < out.length; i += 4) {
        u.push(out[i])
        v.push(out[i + 1])
        scale.push(out[i + 2])
        row.push(out[i + 3] + rowBase)
        base.push(b)
        nvs.push(p.nv)
        nus.push(p.nu)
        part.push(index)
        top = Math.max(top, out[i + 3])
      }
      rowBase += top + 1
    }
  })
  const count = u.length
  const corner = new Float32Array(count * 4)
  const weight = new Float32Array(count * 4)
  const birth = new Float32Array(count)
  const tone = new Float32Array(count)
  const column = new Int32Array(count)
  const rowStart = []
  for (let i = 0; i < count; i++) {
    const nv = nvs[i]
    // keep the 2x2 cell inside the sheet; the fraction absorbs the difference
    const iu = Math.min(Math.floor(u[i]), nus[i] - 2)
    const iv = Math.min(Math.floor(v[i]), nv - 2)
    const fu = u[i] - iu
    const fv = v[i] - iv
    const c = base[i] + iu * nv + iv
    corner[i * 4] = c
    corner[i * 4 + 1] = c + 1
    corner[i * 4 + 2] = c + nv
    corner[i * 4 + 3] = c + nv + 1
    weight[i * 4] = (1 - fu) * (1 - fv)
    weight[i * 4 + 1] = (1 - fu) * fv
    weight[i * 4 + 2] = fu * (1 - fv)
    weight[i * 4 + 3] = fu * fv
    let bth = 0
    let tn = 0
    for (let q = 0; q < 4; q++) {
      bth += births[corner[i * 4 + q]] * weight[i * 4 + q]
      tn += tones[corner[i * 4 + q]] * weight[i * 4 + q]
    }
    birth[i] = bth
    tone[i] = tn
    if (i === 0 || row[i] !== row[i - 1]) rowStart.push(i)
    column[i] = i - rowStart[rowStart.length - 1]
  }
  return { count, corner, weight, birth, tone, column, rowStart, scale: Float32Array.from(scale), part: Int32Array.from(part) }
}

/** Bilinear lookup of a per-vertex 3D field at each character (Typeset.gather). */
export function gather(text, P, out = new Float32Array(text.count * 3)) {
  for (let i = 0; i < text.count; i++) {
    let x = 0
    let y = 0
    let z = 0
    for (let q = 0; q < 4; q++) {
      const c = text.corner[i * 4 + q] * 4
      const w = text.weight[i * 4 + q]
      x += P[c] * w
      y += P[c + 1] * w
      z += P[c + 2] * w
    }
    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }
  return out
}
