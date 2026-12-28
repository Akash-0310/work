// Rose colour schemes: base (deep heart of the petal), body, edge (lighter rim), sheen.
export const ROSE_COLORS = {
  crimson: { label: 'Crimson', base: '#3d0010', body: '#b0102e', edge: '#ff5a7a', sheen: '#ff9fb4', swatch: '#c2143a' },
  scarlet: { label: 'Scarlet', base: '#4a0505', body: '#d01818', edge: '#ff6a52', sheen: '#ffb09a', swatch: '#e01f1f' },
  blush: { label: 'Blush', base: '#7a1f3d', body: '#f07aa0', edge: '#ffd6e2', sheen: '#fff0f5', swatch: '#f48fb1' },
  ivory: { label: 'Moon White', base: '#b8a58a', body: '#f3ece0', edge: '#ffffff', sheen: '#ffffff', swatch: '#f5efe4' },
  lavender: { label: 'Lavender', base: '#3b1f63', body: '#a07ad8', edge: '#e6d6ff', sheen: '#f3ebff', swatch: '#a986e0' },
  golden: { label: 'Golden', base: '#7a3d05', body: '#f0a830', edge: '#ffe6a6', sheen: '#fff2cc', swatch: '#f2ad3a' },
  midnight: { label: 'Midnight', base: '#050a2e', body: '#2a3fae', edge: '#8fa8ff', sheen: '#c8d4ff', swatch: '#3149c0' },
  // a "black" rose is a very deep wine-black; the sheen keeps it catching the moonlight
  black: { label: 'Black', base: '#000000', body: '#0b0306', edge: '#24090f', sheen: '#6e5a66', swatch: '#0d0609', ring: '#8a4a64' },
  emerald: { label: 'Green', base: '#021a08', body: '#167a32', edge: '#5fcf76', sheen: '#a8f0b8', swatch: '#1f9a44' },
}

// Background atmospheres: sky gradient (zenith, mid, horizon), fog, accent glow.
export const ATMOSPHERES = {
  midnight: { label: 'Midnight', zenith: '#02030a', mid: '#081233', horizon: '#2b1850', fog: '#0a0f26', accent: '#6c5ce7' },
  amethyst: { label: 'Amethyst', zenith: '#05020d', mid: '#1c0b38', horizon: '#5a1f62', fog: '#160a2a', accent: '#c06bff' },
  roseDusk: { label: 'Rose Dusk', zenith: '#06030c', mid: '#24102e', horizon: '#7a2a4a', fog: '#1d0c1f', accent: '#ff6b9a' },
  aurora: { label: 'Aurora', zenith: '#010509', mid: '#06202c', horizon: '#164b4f', fog: '#051a20', accent: '#4fffc8' },
  silver: { label: 'Silver Night', zenith: '#030409', mid: '#121a2e', horizon: '#3b4766', fog: '#0f1424', accent: '#cfd8ff' },
}
