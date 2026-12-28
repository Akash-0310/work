import * as THREE from 'three'
import { rng } from './useFppLook'

// Textures painted on a canvas at runtime, so the worlds need no image downloads.
const cache = new Map()

function canvasTexture(key, w, h, paint, { repeat = false, color = true } = {}) {
  if (cache.has(key)) return cache.get(key)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  cache.set(key, t)
  return t
}

/** A broad tropical leaf (banana / elephant ear), pointing up the texture, transparent around it. */
export function leafTexture() {
  return canvasTexture('leaf', 256, 512, (g, w, h) => {
    const cx = w / 2
    const path = new Path2D()
    path.moveTo(cx, h * 0.98)
    path.bezierCurveTo(w * 0.02, h * 0.75, w * 0.04, h * 0.2, cx, h * 0.02)
    path.bezierCurveTo(w * 0.96, h * 0.2, w * 0.98, h * 0.75, cx, h * 0.98)
    const grad = g.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, '#2f6b33')
    grad.addColorStop(0.5, '#4f9a4a')
    grad.addColorStop(1, '#2a5f2e')
    g.fillStyle = grad
    g.fill(path)
    g.save()
    g.clip(path)
    // veins
    g.strokeStyle = 'rgba(190,230,160,0.55)'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(cx, h * 0.98)
    g.lineTo(cx, h * 0.03)
    g.stroke()
    g.lineWidth = 1.6
    g.strokeStyle = 'rgba(170,215,140,0.35)'
    for (let y = h * 0.92; y > h * 0.08; y -= 14) {
      for (const s of [-1, 1]) {
        g.beginPath()
        g.moveTo(cx, y)
        g.quadraticCurveTo(cx + s * w * 0.25, y - 10, cx + s * w * 0.5, y - 38)
        g.stroke()
      }
    }
    // a couple of rain tears in the blade, like real banana leaves
    const r = rng(7)
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 4; i++) {
      const y = h * (0.25 + r() * 0.55)
      const s = r() < 0.5 ? -1 : 1
      g.beginPath()
      g.moveTo(cx + s * 6, y)
      g.lineTo(cx + s * w * 0.55, y - 30)
      g.lineWidth = 2.5
      g.stroke()
    }
    g.restore()
  })
}

/** A feathery frond (fern or palm): a stem with many thin leaflets. */
export function frondTexture(kind = 'fern') {
  return canvasTexture(`frond-${kind}`, 256, 512, (g, w, h) => {
    const r = rng(kind === 'fern' ? 3 : 11)
    const cx = w / 2
    const palm = kind === 'palm'
    g.lineCap = 'round'
    g.strokeStyle = palm ? '#3c5a2a' : '#2f5f2c'
    g.lineWidth = palm ? 7 : 5
    g.beginPath()
    g.moveTo(cx, h)
    g.lineTo(cx, 4)
    g.stroke()
    const n = palm ? 46 : 34
    for (let i = 0; i < n; i++) {
      const t = i / n
      const y = h * (0.97 - t * 0.93)
      const len = w * 0.48 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) * (palm ? 1 : 0.9)
      for (const s of [-1, 1]) {
        const tint = 0.75 + r() * 0.4
        const base = palm ? [70, 112, 52] : [58, 120, 60]
        g.strokeStyle = `rgb(${base.map((v) => Math.min(255, v * tint)).join(',')})`
        g.lineWidth = palm ? 11 - t * 6 : 7 - t * 4
        g.beginPath()
        g.moveTo(cx, y)
        const droop = palm ? 40 : 18
        g.quadraticCurveTo(cx + s * len * 0.5, y - 12, cx + s * len, y + droop * (0.4 + r() * 0.6))
        g.stroke()
      }
    }
  })
}

/** Soft round puff, used for mist, haze and clouds. */
export function puffTexture() {
  return canvasTexture('puff', 128, 128, (g, w, h) => {
    const r = rng(5)
    for (let i = 0; i < 14; i++) {
      const x = w * (0.3 + r() * 0.4)
      const y = h * (0.35 + r() * 0.3)
      const rad = w * (0.18 + r() * 0.22)
      const grad = g.createRadialGradient(x, y, 0, x, y, rad)
      grad.addColorStop(0, 'rgba(255,255,255,0.22)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, w, h)
    }
  })
}

/** Long streaky cloud for the sunset sky (white; tinted by material colour). */
export function streakCloudTexture(seed = 1) {
  return canvasTexture(`cloud-${seed}`, 512, 128, (g, w, h) => {
    const r = rng(seed * 31)
    for (let i = 0; i < 40; i++) {
      const x = w * (0.1 + r() * 0.8)
      const y = h * (0.45 + (r() - 0.5) * 0.35)
      const rx = w * (0.06 + r() * 0.16)
      const ry = h * (0.08 + r() * 0.14)
      g.save()
      g.translate(x, y)
      g.scale(rx / ry, 1)
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, ry)
      grad.addColorStop(0, `rgba(255,255,255,${0.16 + r() * 0.12})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(0, 0, ry, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  })
}

/** Tileable speckled ground: base colour plus thousands of small marks. */
export function groundTexture(key, { base, marks, count = 9000, size = 512, maxR = 3 }) {
  return canvasTexture(
    `ground-${key}`,
    size,
    size,
    (g, w, h) => {
      const r = rng(key.length * 97)
      g.fillStyle = base
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < count; i++) {
        const x = r() * w
        const y = r() * h
        const rad = 0.5 + r() * maxR
        const ry = rad * (0.4 + r() * 0.6)
        const rot = r() * Math.PI
        g.fillStyle = marks[Math.floor(r() * marks.length)]
        g.globalAlpha = 0.25 + r() * 0.6
        // draw wrapped copies so the tile has no seams
        for (const dx of [-w, 0, w])
          for (const dy of [-h, 0, h]) {
            g.beginPath()
            g.ellipse(x + dx, y + dy, rad, ry, rot, 0, Math.PI * 2)
            g.fill()
          }
      }
      g.globalAlpha = 1
    },
    { repeat: true },
  )
}
