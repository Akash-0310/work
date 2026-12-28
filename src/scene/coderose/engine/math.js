// Small numeric helpers shared by the sculptures, standing in for numpy and scipy
// in the FORM//FLUX engine (https://github.com/Sxnjiq/formflux, MIT).

export const lerp = (a, b, k) => a + (b - a) * k
export const smooth = (a, b, x) => {
  let k = (x - a) / (b - a)
  k = k < 0 ? 0 : k > 1 ? 1 : k
  return k * k * (3 - 2 * k)
}
export const clip = (x, a, b) => (x < a ? a : x > b ? b : x)
export const lin = (a, b, n, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1))

/** Seeded random numbers: uniform, normal, exponential, choice. */
export function random(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  let spare = null
  const normal = () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    const u = Math.max(next(), 1e-12)
    const v = next()
    const r = Math.sqrt(-2 * Math.log(u))
    spare = r * Math.sin(2 * Math.PI * v)
    return r * Math.cos(2 * Math.PI * v)
  }
  return {
    random: next,
    uniform: (lo, hi) => lo + (hi - lo) * next(),
    normal,
    exponential: (scale) => -scale * Math.log(1 - next()),
    integer: (lo, hi) => lo + Math.floor(next() * (hi - lo)), // [lo, hi)
    sign: () => (next() < 0.5 ? -1 : 1),
    permutation(n) {
      const p = Array.from({ length: n }, (_, i) => i)
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[p[i], p[j]] = [p[j], p[i]]
      }
      return p
    },
  }
}

/** Monotone cubic interpolation (scipy's PchipInterpolator) of one or more columns. */
export function pchip(xs, ys) {
  const n = xs.length
  const cols = Array.isArray(ys[0]) ? ys[0].length : 0
  const column = (c) => (cols ? ys.map((y) => y[c]) : ys)
  const slopes = (y) => {
    const h = []
    const d = []
    for (let i = 0; i < n - 1; i++) {
      h.push(xs[i + 1] - xs[i])
      d.push((y[i + 1] - y[i]) / h[i])
    }
    const m = new Array(n).fill(0)
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] > 0) {
        const w1 = 2 * h[i] + h[i - 1]
        const w2 = h[i] + 2 * h[i - 1]
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
      }
    }
    const end = (h0, h1, d0, d1) => {
      let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
      if (Math.sign(s) !== Math.sign(d0)) s = 0
      else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > Math.abs(3 * d0)) s = 3 * d0
      return s
    }
    if (n === 2) m[0] = m[1] = d[0]
    else {
      m[0] = end(h[0], h[1], d[0], d[1])
      m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3])
    }
    return m
  }
  const all = (cols ? Array.from({ length: cols }, (_, c) => c) : [0]).map((c) => {
    const y = column(c)
    return { y, m: slopes(y) }
  })
  const at = (x, { y, m }) => {
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1]
  }
  return cols ? (x) => all.map((c) => at(x, c)) : (x) => at(x, all[0])
}

/** scipy.ndimage.gaussian_filter1d with mode 'nearest', on rows of equal-length columns. */
export function gaussianRows(rows, sigma) {
  const radius = Math.round(4 * sigma)
  const w = []
  let sum = 0
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma))
    w.push(v)
    sum += v
  }
  const n = rows.length
  return rows.map((_, i) =>
    rows[0].map((__, c) => {
      let acc = 0
      for (let k = -radius; k <= radius; k++) acc += rows[Math.min(n - 1, Math.max(0, i + k))][c] * w[k + radius]
      return acc / sum
    }),
  )
}

/** Unit vector helpers on [x, y, z] arrays. */
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  unit(a) {
    const l = Math.max(Math.hypot(a[0], a[1], a[2]), 1e-9)
    return [a[0] / l, a[1] / l, a[2] / l]
  },
  lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
}

/** Cheap divergence-free wind used for loose characters (particles.curl). */
export function curl(x, y, z, t, out = [0, 0, 0]) {
  out[0] = Math.sin(1.7 * y + t) + Math.cos(2.3 * z - t)
  out[1] = Math.sin(1.9 * z + t) + Math.cos(1.5 * x + t)
  out[2] = Math.sin(2.1 * x - t) + Math.cos(1.8 * y + t)
  return out
}

/** Lay out parts in one flat vertex array: each gets offset and count. */
export function layoutParts(parts) {
  let offset = 0
  for (const p of parts) {
    p.offset = offset
    p.count = p.n * p.nu * p.nv
    offset += p.count
  }
  return offset
}

/**
 * Write a closed ellipsoid (geometry.ellipsoid) into out at vertex `base`.
 * Rows of text are its parallels.
 */
export function ellipsoid(out, base, center, radii, nu = 40, nv = 24) {
  let o = base * 4
  for (let i = 0; i < nu; i++) {
    const a = lin(-Math.PI, Math.PI, nu, i)
    for (let j = 0; j < nv; j++) {
      const b = lin(-Math.PI / 2, Math.PI / 2, nv, j)
      out[o] = center[0] + Math.cos(b) * Math.sin(a) * radii[0]
      out[o + 1] = center[1] + Math.sin(b) * radii[1]
      out[o + 2] = center[2] + Math.cos(b) * Math.cos(a) * radii[2]
      o += 4
    }
  }
}

/**
 * Sweep circles along paths (geometry.tubes): paths[n][nu] of [x,y,z],
 * radius(n, i, j) and a fixed helper direction per path so tubes never twist.
 * `helper` null picks one per point like geometry.tube.
 */
const RINGS = {}
function ring(sides) {
  if (!RINGS[sides]) {
    const cos = new Float64Array(sides)
    const sin = new Float64Array(sides)
    for (let j = 0; j < sides; j++) {
      cos[j] = Math.cos((2 * Math.PI * j) / (sides - 1))
      sin[j] = Math.sin((2 * Math.PI * j) / (sides - 1))
    }
    RINGS[sides] = { cos, sin }
  }
  return RINGS[sides]
}

export function tubes(out, base, paths, nu, sides, radius, helper) {
  let o = base * 4
  const { cos, sin } = ring(sides)
  const n = paths.length / (nu * 3)
  for (let p = 0; p < n; p++) {
    const P = p * nu * 3
    for (let i = 0; i < nu; i++) {
      const a = i === 0 ? 0 : i - 1
      const b = i === nu - 1 ? nu - 1 : i + 1
      let tx = (paths[P + b * 3] - paths[P + a * 3]) / (b - a)
      let ty = (paths[P + b * 3 + 1] - paths[P + a * 3 + 1]) / (b - a)
      let tz = (paths[P + b * 3 + 2] - paths[P + a * 3 + 2]) / (b - a)
      let l = Math.max(Math.hypot(tx, ty, tz), 1e-9)
      tx /= l
      ty /= l
      tz /= l
      let hx, hy, hz
      if (helper) {
        hx = helper[p * 3]
        hy = helper[p * 3 + 1]
        hz = helper[p * 3 + 2]
      } else {
        const far = Math.abs(tx) > 0.9
        hx = far ? 0 : 1
        hy = far ? 1 : 0
        hz = 0
      }
      let sx = ty * hz - tz * hy
      let sy = tz * hx - tx * hz
      let sz = tx * hy - ty * hx
      l = Math.max(Math.hypot(sx, sy, sz), 1e-9)
      sx /= l
      sy /= l
      sz /= l
      const ox = ty * sz - tz * sy
      const oy = tz * sx - tx * sz
      const oz = tx * sy - ty * sx
      const cx = paths[P + i * 3]
      const cy = paths[P + i * 3 + 1]
      const cz = paths[P + i * 3 + 2]
      for (let j = 0; j < sides; j++) {
        const r = radius(p, i, j)
        const c = cos[j] * r
        const s = sin[j] * r
        out[o] = cx + c * sx + s * ox
        out[o + 1] = cy + c * sy + s * oy
        out[o + 2] = cz + c * sz + s * oz
        o += 4
      }
    }
  }
}
