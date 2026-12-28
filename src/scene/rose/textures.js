import * as THREE from 'three'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

function seeded(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

/** Shared vein layout so the colour map and bump map line up exactly. */
function veinPaths(S, seed = 42) {
  const rand = seeded(seed)
  const veins = []
  for (let i = 0; i < 46; i++) {
    const x0 = S / 2 + (rand() - 0.5) * 26
    const spread = (rand() - 0.5) * 2
    const x1 = S / 2 + spread * S * 0.5
    const y1 = rand() * S * 0.06
    const main = { pts: [x0, S, x0 + spread * 40, S * 0.65, x1 - spread * 30, S * 0.3, x1, y1], w: 0.8 + rand() * 1.4 }
    veins.push(main)
    // finer branches peeling off toward the rim
    const branches = 1 + Math.floor(rand() * 3)
    for (let b = 0; b < branches; b++) {
      const t = 0.35 + rand() * 0.45
      const bx = x0 + (x1 - x0) * t + spread * 20 * (1 - t)
      const by = S * (1 - t * 0.95)
      const dir = rand() < 0.5 ? -1 : 1
      const len = 40 + rand() * 90
      veins.push({
        pts: [bx, by, bx + dir * len * 0.3, by - len * 0.4, bx + dir * len * 0.7, by - len * 0.7, bx + dir * len, by - len],
        w: 0.4 + rand() * 0.7,
      })
    }
  }
  return veins
}

function strokeVeins(g, veins, style, widthMul = 1) {
  g.strokeStyle = style
  for (const v of veins) {
    const p = v.pts
    g.lineWidth = v.w * widthMul
    g.beginPath()
    g.moveTo(p[0], p[1])
    g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7])
    g.stroke()
  }
}

/** Petal colour map: golden claw → deep base → body → luminous rim, veins, mottling, velvet grain. */
export function petalTexture(pal) {
  const S = 512
  const [c, g] = canvas(S, S)
  // canvas top = petal tip (v = 1)
  const grad = g.createLinearGradient(0, S, 0, 0)
  grad.addColorStop(0, '#d8bf5a') // a whisper of gold at the claw, like a real rose
  grad.addColorStop(0.06, pal.base)
  grad.addColorStop(0.4, pal.body)
  grad.addColorStop(0.78, pal.body)
  grad.addColorStop(0.95, pal.edge)
  grad.addColorStop(1, pal.body)
  g.fillStyle = grad
  g.fillRect(0, 0, S, S)

  // lighter, slightly translucent margins near the top and sides
  const side = g.createLinearGradient(0, 0, S, 0)
  side.addColorStop(0, pal.edge)
  side.addColorStop(0.16, 'rgba(0,0,0,0)')
  side.addColorStop(0.84, 'rgba(0,0,0,0)')
  side.addColorStop(1, pal.edge)
  g.globalAlpha = 0.4
  g.fillStyle = side
  g.fillRect(0, 0, S, S * 0.7)
  g.globalAlpha = 1

  // natural mottling: soft blotches of deeper and lighter pigment
  const rand = seeded(7)
  for (let i = 0; i < 60; i++) {
    const x = rand() * S
    const y = rand() * S * 0.9
    const r = 20 + rand() * 70
    const dark = rand() < 0.55
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, dark ? 'rgba(40,0,10,0.09)' : 'rgba(255,230,240,0.06)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // deep heart shading
  const heart = g.createRadialGradient(S / 2, S * 1.05, 10, S / 2, S * 1.05, S * 0.75)
  heart.addColorStop(0, 'rgba(10,0,4,0.6)')
  heart.addColorStop(1, 'rgba(10,0,4,0)')
  g.fillStyle = heart
  g.fillRect(0, 0, S, S)

  // veins: a darker core with a faint light halo
  const veins = veinPaths(S)
  strokeVeins(g, veins, 'rgba(255,255,255,0.05)', 3)
  strokeVeins(g, veins, 'rgba(30,0,8,0.16)', 1)

  // a delicate darker line right at the rim, then the velvet sheen just inside it
  const rim = g.createLinearGradient(0, 0, 0, 26)
  rim.addColorStop(0, 'rgba(20,0,6,0.35)')
  rim.addColorStop(0.25, 'rgba(255,240,245,0.12)')
  rim.addColorStop(1, 'rgba(255,240,245,0)')
  g.fillStyle = rim
  g.fillRect(0, 0, S, 26)

  // velvet grain
  const img = g.getImageData(0, 0, S, S)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 12
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.6))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.7))
  }
  g.putImageData(img, 0, 0)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Height map: raised veins, soft crinkles across the petal and fine velvet pores. */
export function petalBumpTexture() {
  const S = 512
  const [c, g] = canvas(S, S)
  g.fillStyle = 'rgb(128,128,128)'
  g.fillRect(0, 0, S, S)
  // gentle horizontal crinkles, strongest toward the rim
  const rand = seeded(99)
  for (let i = 0; i < 26; i++) {
    const y = rand() * S * 0.85
    const amp = 6 + rand() * 14
    g.strokeStyle = `rgba(${rand() < 0.5 ? '160,160,160' : '96,96,96'},${0.25 + (1 - y / S) * 0.35})`
    g.lineWidth = 6 + rand() * 14
    g.beginPath()
    g.moveTo(0, y)
    for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * amp)
    g.stroke()
  }
  g.filter = 'blur(6px)'
  g.drawImage(c, 0, 0)
  g.filter = 'none'
  const veins = veinPaths(S)
  strokeVeins(g, veins, 'rgba(200,200,200,0.5)', 2.2)
  strokeVeins(g, veins, 'rgba(235,235,235,0.6)', 0.9)
  const img = g.getImageData(0, 0, S, S)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 22
    img.data[i] += n
    img.data[i + 1] += n
    img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.anisotropy = 8
  return tex
}

export function leafTexture() {
  const S = 256
  const [c, g] = canvas(S, S)
  const grad = g.createLinearGradient(0, S, 0, 0)
  grad.addColorStop(0, '#1f4a1c')
  grad.addColorStop(0.5, '#2f6b28')
  grad.addColorStop(1, '#244f20')
  g.fillStyle = grad
  g.fillRect(0, 0, S, S)
  const edge = g.createLinearGradient(0, 0, S, 0)
  edge.addColorStop(0, 'rgba(10,30,8,0.6)')
  edge.addColorStop(0.25, 'rgba(0,0,0,0)')
  edge.addColorStop(0.75, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(10,30,8,0.6)')
  g.fillStyle = edge
  g.fillRect(0, 0, S, S)
  // midrib + lateral veins
  g.strokeStyle = 'rgba(190,220,150,0.55)'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(S / 2, S)
  g.lineTo(S / 2, 0)
  g.stroke()
  g.lineWidth = 1.2
  g.strokeStyle = 'rgba(170,210,130,0.35)'
  for (let i = 1; i < 11; i++) {
    const y = S - (i / 11) * S
    for (const dir of [-1, 1]) {
      g.beginPath()
      g.moveTo(S / 2, y)
      g.quadraticCurveTo(S / 2 + dir * S * 0.2, y - 18, S / 2 + dir * S * 0.48, y - 40)
      g.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function stemTexture() {
  const [c, g] = canvas(64, 256)
  g.fillStyle = '#28541f'
  g.fillRect(0, 0, 64, 256)
  const rand = seeded(9)
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rand() > 0.5 ? '120,160,80' : '10,30,10'},${0.08 + rand() * 0.12})`
    g.fillRect(rand() * 64, 0, 1 + rand() * 3, 256)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 6)
  return tex
}

/** Soft radial glow used for halos and sprites. */
export function glowTexture(inner = 'rgba(255,255,255,1)', size = 256) {
  const [c, g] = canvas(size, size)
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, inner)
  grad.addColorStop(0.18, 'rgba(255,255,255,0.45)')
  grad.addColorStop(0.45, 'rgba(255,255,255,0.12)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
