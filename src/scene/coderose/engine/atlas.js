// Printable ASCII baked into one texture: a canvas port of FORM//FLUX's glyphs.Atlas
// (https://github.com/Sxnjiq/formflux, MIT). The font is DejaVu Sans Mono Bold,
// served from /fonts with its own licence (public/fonts/LICENSE_DEJAVU.txt).
import * as THREE from 'three'

export const CELL = 1.3 // atlas cell / font size
export const SOLID = 95 // extra layer after printable ASCII
export const DENSE = '@#%&$8WM' // strongest light
export const SPARSE = '+=<>{}[]' // deepest shade
export const RAMP = '.:=+*#%@' // shade to light, for parts whose characters light picks
const COLS = 16
const ROWS = 6
const PX = 64 // pixels per cell
const FAMILY = 'FormfluxMono'

let fontReady = null
function loadFont() {
  if (!fontReady) {
    const url = `${import.meta.env.BASE_URL}fonts/DejaVuSansMono-Bold.ttf`
    fontReady =
      typeof FontFace === 'undefined'
        ? Promise.resolve(false)
        : new FontFace(FAMILY, `url(${url})`)
            .load()
            .then((face) => (document.fonts.add(face), true))
            .catch(() => false)
  }
  return fontReady
}

function draw(canvas, family) {
  const g = canvas.getContext('2d')
  const size = PX / CELL
  g.clearRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = '#fff'
  g.font = `bold ${size}px ${family}`
  g.textBaseline = 'alphabetic'
  const m = g.measureText('0')
  const ascent = m.fontBoundingBoxAscent ?? size * 0.928
  const descent = m.fontBoundingBoxDescent ?? size * 0.236
  const x = (PX - m.width) / 2
  const y = (PX - ascent - descent) / 2 + ascent
  for (let i = 0; i < 95; i++) {
    const cx = (i % COLS) * PX
    const cy = Math.floor(i / COLS) * PX
    g.fillText(String.fromCharCode(32 + i), cx + x, cy + y)
  }
  g.fillRect((SOLID % COLS) * PX, Math.floor(SOLID / COLS) * PX, PX, PX)
}

/** A texture that starts with the fallback monospace and switches to DejaVu once loaded. */
export function glyphAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = COLS * PX
  canvas.height = ROWS * PX
  draw(canvas, 'monospace')
  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = 4
  texture.colorSpace = THREE.NoColorSpace
  loadFont().then((ok) => {
    if (!ok) return
    draw(canvas, FAMILY)
    texture.needsUpdate = true
  })
  return texture
}

export const layers = (chars) => [...chars].map((c) => c.charCodeAt(0) - 32)
