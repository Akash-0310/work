// The countdown, written in stars. The same 1320 stars always make up the time: when a digit
// changes, its stars flow into the next one. In the last ten seconds they all gather into a
// single number, and at midnight they burst and settle into the new year.
const COUNT = 1320 // divides evenly between 6, 4, 2 and 1 digits
const TAU = Math.PI * 2
const FONT = '"Inter", system-ui, sans-serif'
const COLORS = ['255,244,226', '255,211,150', '255,150,178', '176,190,255']

/** Points that fill a digit evenly, best first: any first k of them already cover the shape. */
function sampleDigit(char) {
  const H = 150
  const c = document.createElement('canvas')
  c.width = 130
  c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })
  g.font = `600 ${H * 1.3}px ${FONT}`
  g.textAlign = 'center'
  g.fillText(char, 65, H - 4)
  const data = g.getImageData(0, 0, 130, H).data
  const px = []
  for (let y = 0; y < H; y++) for (let x = 0; x < 130; x++) if (data[(y * 130 + x) * 4 + 3] > 128) px.push([x, y])
  // shuffled, so places that are equally good are not all taken from the top first
  for (let i = px.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[px[i], px[j]] = [px[j], px[i]]
  }
  const far = new Float32Array(px.length).fill(1e9)
  const out = []
  let pick = 0
  for (let n = 0; n < COUNT; n++) {
    const [x, y] = px[pick]
    out.push([(x - 65) / H, (y - H / 2) / H])
    let best = -1
    for (let i = 0; i < px.length; i++) {
      const d = (px[i][0] - x) ** 2 + (px[i][1] - y) ** 2
      if (d < far[i]) far[i] = d
      if (far[i] > best) {
        best = far[i]
        pick = i
      }
    }
  }
  out.area = px.length / (H * H) // in digit heights squared
  return out
}

function makeSprite(rgb) {
  const c = document.createElement('canvas')
  c.width = c.height = 48
  const g = c.getContext('2d')
  const f = g.createRadialGradient(24, 24, 0, 24, 24, 24)
  f.addColorStop(0, `rgba(${rgb},1)`)
  f.addColorStop(0.24, `rgba(${rgb},.95)`)
  f.addColorStop(0.38, `rgba(${rgb},.22)`)
  f.addColorStop(1, `rgba(${rgb},0)`)
  g.fillStyle = f
  g.fillRect(0, 0, 48, 48)
  return c
}

const pad = (n) => String(n).padStart(2, '0')

/** What to write for this many seconds left, as rows of [digits, label]. */
function rowsFor(left, narrow) {
  if (left === 0) return [[['2027', '']]]
  if (left <= 10) return [[[String(left), '']]]
  const h = Math.floor(left / 3600)
  const m = [pad(Math.floor(left / 60) % 60), 'minutes']
  const s = [pad(left % 60), 'seconds']
  if (!h) return [[m, s]]
  const hh = [pad(Math.min(h, 99)), h === 1 ? 'hour' : 'hours']
  return narrow ? [[hh, m], [s]] : [[hh, m, s]]
}

export function createSky(canvas, stage) {
  const g = canvas.getContext('2d')
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const sprites = COLORS.map(makeSprite)
  const digits = {}
  const ordered = {}
  // the still stars get a canvas of their own and are drawn once
  const backdrop = document.createElement('canvas')
  canvas.before(backdrop)
  let W = 0
  let H = 0
  let dpr = 1
  let left = null
  let labels = []
  let sparks = []
  let nextRocket = Infinity
  let rocketsUntil = 0
  let regroupAt = 0
  let raf = 0

  const stars = Array.from({ length: COUNT }, (_, i) => ({
    x: Math.random(), y: Math.random(), fx: 0, fy: 0, tx: 0, ty: 0, at: 0, dur: 0, bend: 0, r: 0, fr: 0, tr: 0,
    key: '', seed: Math.random(), tint: i % 9 === 0 ? 1 : i % 23 === 0 ? 2 : 0,
  }))

  // sorted by angle, so a star travels to the matching part of the next digit
  function points(char, k) {
    digits[char] ||= sampleDigit(char)
    return (ordered[char + k] ||= digits[char].slice(0, k).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])))
  }

  function send(s, x, y, r, dur, delay, now) {
    s.fx = s.x
    s.fy = s.y
    s.fr = s.r
    s.tx = x
    s.ty = y
    s.tr = r
    s.at = now + delay
    s.dur = calm ? 0 : dur
    s.bend = (s.seed - 0.5) * 0.5
  }

  /** Give every star its place in the current time. */
  function arrange(now, slow) {
    const box = stage.getBoundingClientRect()
    const rows = rowsFor(left, box.width < 620)
    const slots = []
    labels = []
    const gapRow = 0.42
    const width = (row) => row.reduce((w, [t]) => w + t.length * 0.74, 0) + (row.length - 1) * 0.42
    const widest = Math.max(...rows.map(width))
    const tall = rows.length + (rows.length - 1) * gapRow + (rows[0][0][1] ? 0.3 : 0)
    const size = Math.min((box.width * 0.9) / widest, (box.height * 0.96) / tall, left <= 10 ? 420 : 250)
    let y = box.top + (box.height - tall * size) / 2 + size / 2
    for (const row of rows) {
      let x = box.left + box.width / 2 - (width(row) * size) / 2
      for (const [text, label] of row) {
        const x0 = x
        for (const char of text) {
          slots.push([char, x + 0.37 * size, y])
          x += 0.74 * size
        }
        if (label) labels.push([label, (x0 + x) / 2, y + size * 0.5 + Math.max(20, size * 0.17)])
        x += 0.42 * size
      }
      y += size * (1 + gapRow)
    }
    const k = COUNT / slots.length
    slots.forEach(([char, cx, cy], n) => {
      const key = `${char}|${k}|${cx.toFixed(1)}|${cy.toFixed(1)}|${size.toFixed(1)}`
      const pts = points(char, k)
      // big enough to nearly touch, so every digit is equally bright and reads at a glance
      const r = size * 0.5 * Math.sqrt(digits[char].area / k)
      for (let i = 0; i < k; i++) {
        const s = stars[n * k + i]
        if (s.key === key) continue
        s.key = key
        const quick = !slow && n === slots.length - 1
        send(s, cx + pts[i][0] * size, cy + pts[i][1] * size, r * (0.8 + s.seed * 0.4),
          slow ? 1500 : quick ? 380 : 620, s.seed * (slow ? 500 : quick ? 90 : 220), now)
      }
    })
  }

  function burst(x, y, now, n = 70) {
    const tint = Math.floor(Math.random() * COLORS.length)
    const power = Math.min(W, H) * (0.22 + Math.random() * 0.16)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU
      const v = power * (0.55 + 0.45 * Math.sqrt(Math.random()))
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: now, life: 1300 + Math.random() * 900, tint, seed: Math.random() })
    }
  }

  function resize() {
    W = innerWidth
    H = innerHeight
    dpr = Math.min(devicePixelRatio || 1, 2)
    for (const c of [canvas, backdrop]) {
      c.width = W * dpr
      c.height = H * dpr
    }
    const b = backdrop.getContext('2d')
    b.scale(dpr, dpr)
    for (let i = 0; i < (W * H) / 3800; i++) {
      const r = 0.6 + Math.random() ** 4 * 2.6
      b.globalAlpha = 0.15 + Math.random() * 0.5
      b.drawImage(sprites[Math.random() < 0.7 ? 0 : 3], Math.random() * W, Math.random() * H, r * 2.6, r * 2.6)
    }
    if (left !== null) {
      regroupAt = 0
      arrange(performance.now(), false)
    }
  }

  function draw(now) {
    raf = requestAnimationFrame(draw)
    if (regroupAt && now > regroupAt) {
      regroupAt = 0
      arrange(now, true)
    }
    if (now > nextRocket) {
      burst(W * (0.12 + Math.random() * 0.76), H * (0.08 + Math.random() * 0.4), now)
      nextRocket = now + (now < rocketsUntil ? 350 + Math.random() * 500 : 2600 + Math.random() * 3000)
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalCompositeOperation = 'lighter'
    for (const s of stars) {
      const k = s.dur ? Math.min(1, Math.max(0, (now - s.at) / s.dur)) : 1
      const e = k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2
      const arc = Math.sin(e * Math.PI) * s.bend
      const dx = s.tx - s.fx
      const dy = s.ty - s.fy
      s.x = s.fx + dx * e - dy * arc
      s.y = s.fy + dy * e + dx * arc
      s.r = s.fr + (s.tr - s.fr) * e
      const d = s.r * 5.2
      const sway = calm ? 0 : Math.sin(now * 0.0012 + s.seed * TAU) * s.r * 0.18
      g.globalAlpha = calm ? 0.9 : 0.78 + 0.22 * Math.sin(now * (0.001 + s.seed * 0.003) + s.seed * 60)
      g.drawImage(sprites[s.tint], s.x - d / 2 + sway, s.y - d / 2, d, d)
    }
    if (sparks.length) {
      sparks = sparks.filter((p) => now - p.at < p.life)
      for (const p of sparks) {
        const t = (now - p.at) / 1000
        const drag = (1 - Math.exp(-2.4 * t)) / 1.25
        const u = (now - p.at) / p.life
        const d = 13 * (1 - u * 0.6)
        g.globalAlpha = (1 - u) ** 1.4 * (0.7 + 0.3 * Math.sin(now * 0.03 + p.seed * 50))
        g.drawImage(sprites[p.tint], p.x + p.vx * drag - d / 2, p.y + p.vy * drag + 42 * t * t - d / 2, d, d)
      }
    }
    if (labels.length) {
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 0.85
      g.fillStyle = '#d9cfe6'
      g.font = 'italic 400 19px "Cormorant Garamond", serif'
      g.textAlign = 'center'
      for (const [text, x, y] of labels) g.fillText(text, x, y)
    }
  }

  resize()
  for (const s of stars) {
    s.x *= W
    s.y *= H
    s.r = 0.7
  }
  const watch = new ResizeObserver(resize)
  watch.observe(stage)
  raf = requestAnimationFrame(draw)

  return {
    /** Seconds left; call it whenever that changes. */
    set(next) {
      const now = performance.now()
      const first = left === null
      const struck = next === 0 && !first
      left = next
      if (next === 0 && !calm) {
        nextRocket = now + (struck ? 250 : 1500)
        rocketsUntil = struck ? now + 14000 : 0
      }
      if (struck && !calm) {
        // the last number bursts across the whole sky, then comes back as the new year
        const box = stage.getBoundingClientRect()
        labels = []
        for (const s of stars) {
          const a = s.seed * TAU * 40
          const far = Math.max(W, H) * (0.12 + Math.random() * 0.5)
          s.key = ''
          send(s, box.left + box.width / 2 + Math.cos(a) * far, box.top + box.height / 2 + Math.sin(a) * far, 1.4, 1100, 0, now)
        }
        regroupAt = now + 1000
      } else arrange(now, first || next === 10)
    },
    stop() {
      cancelAnimationFrame(raf)
      watch.disconnect()
      backdrop.remove()
    },
  }
}
