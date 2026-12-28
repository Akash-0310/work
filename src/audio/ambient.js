// Procedurally synthesised ambience — no audio assets needed.
import { getAmbientBus, getContext } from './engine'

export const AMBIENTS = [
  { id: 'rain', label: 'Soft rain', icon: '🌧️' },
  { id: 'wind', label: 'Night wind', icon: '🍃' },
  { id: 'night', label: 'Crickets', icon: '🌙' },
  { id: 'waves', label: 'Distant waves', icon: '🌊' },
]

let current = null // { id, gain, nodes: [], timers: [] }
let noiseCache = {}

function noiseBuffer(ctx, kind) {
  if (noiseCache[kind]) return noiseCache[kind]
  const len = ctx.sampleRate * 4
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let last = 0
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02
        d[i] = last * 3.5
      } else if (kind === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046
        b1 = 0.963 * b1 + w * 0.2965164
        b2 = 0.57 * b2 + w * 1.0526913
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16
      } else d[i] = w * 0.5
    }
  }
  noiseCache[kind] = buf
  return buf
}

function noiseSource(ctx, kind) {
  const s = ctx.createBufferSource()
  s.buffer = noiseBuffer(ctx, kind)
  s.loop = true
  s.loopStart = Math.random()
  s.start(0, Math.random() * 3)
  return s
}

function lfo(ctx, freq, depth, target, nodes) {
  const o = ctx.createOscillator()
  o.frequency.value = freq
  const g = ctx.createGain()
  g.gain.value = depth
  o.connect(g).connect(target)
  o.start()
  nodes.push(o, g)
}

const builders = {
  rain(ctx, out, nodes, timers) {
    const hiss = noiseSource(ctx, 'white')
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 900
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 7000
    const g = ctx.createGain()
    g.gain.value = 0.22
    hiss.connect(hp).connect(lp).connect(g).connect(out)
    const body = noiseSource(ctx, 'pink')
    const blp = ctx.createBiquadFilter()
    blp.type = 'lowpass'
    blp.frequency.value = 1200
    const bg = ctx.createGain()
    bg.gain.value = 0.35
    body.connect(blp).connect(bg).connect(out)
    lfo(ctx, 0.07, 0.08, bg.gain, nodes)
    nodes.push(hiss, hp, lp, g, body, blp, bg)
    // individual droplets
    const drop = () => {
      const t = ctx.currentTime
      const o = ctx.createOscillator()
      const dg = ctx.createGain()
      o.frequency.setValueAtTime(1800 + Math.random() * 2600, t)
      o.frequency.exponentialRampToValueAtTime(500, t + 0.05)
      dg.gain.setValueAtTime(0.0001, t)
      dg.gain.exponentialRampToValueAtTime(0.03 + Math.random() * 0.04, t + 0.004)
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
      o.connect(dg).connect(out)
      o.start(t)
      o.stop(t + 0.08)
    }
    timers.push(setInterval(() => Math.random() < 0.7 && drop(), 90))
  },
  wind(ctx, out, nodes) {
    const n = noiseSource(ctx, 'brown')
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 420
    bp.Q.value = 0.9
    const g = ctx.createGain()
    g.gain.value = 0.55
    n.connect(bp).connect(g).connect(out)
    lfo(ctx, 0.05, 260, bp.frequency, nodes)
    lfo(ctx, 0.11, 0.25, g.gain, nodes)
    const n2 = noiseSource(ctx, 'pink')
    const bp2 = ctx.createBiquadFilter()
    bp2.type = 'bandpass'
    bp2.frequency.value = 1400
    bp2.Q.value = 3
    const g2 = ctx.createGain()
    g2.gain.value = 0.06
    n2.connect(bp2).connect(g2).connect(out)
    lfo(ctx, 0.031, 500, bp2.frequency, nodes)
    nodes.push(n, bp, g, n2, bp2, g2)
  },
  night(ctx, out, nodes, timers) {
    // faint air bed
    const n = noiseSource(ctx, 'brown')
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 500
    const g = ctx.createGain()
    g.gain.value = 0.18
    n.connect(lp).connect(g).connect(out)
    nodes.push(n, lp, g)
    // crickets: trains of short sine pulses, panned
    const cricket = (pan, pitch) => {
      const t0 = ctx.currentTime + 0.02
      const o = ctx.createOscillator()
      o.frequency.value = pitch
      const cg = ctx.createGain()
      cg.gain.value = 0
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null
      if (p) p.pan.value = pan
      o.connect(cg)
      ;(p ? cg.connect(p) : cg).connect(out)
      const pulses = 3 + Math.floor(Math.random() * 3)
      for (let i = 0; i < pulses; i++) {
        const t = t0 + i * 0.045
        cg.gain.setValueAtTime(0, t)
        cg.gain.linearRampToValueAtTime(0.025, t + 0.008)
        cg.gain.linearRampToValueAtTime(0, t + 0.03)
      }
      o.start(t0)
      o.stop(t0 + pulses * 0.045 + 0.05)
    }
    const voices = [
      { pan: -0.6, pitch: 4300, every: 900 },
      { pan: 0.5, pitch: 4700, every: 1300 },
      { pan: 0.1, pitch: 3900, every: 2100 },
    ]
    voices.forEach((v) => timers.push(setInterval(() => Math.random() < 0.8 && cricket(v.pan, v.pitch), v.every)))
  },
  waves(ctx, out, nodes) {
    const n = noiseSource(ctx, 'pink')
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 700
    const g = ctx.createGain()
    g.gain.value = 0.3
    n.connect(lp).connect(g).connect(out)
    lfo(ctx, 0.09, 0.27, g.gain, nodes)
    lfo(ctx, 0.09, 450, lp.frequency, nodes)
    nodes.push(n, lp, g)
  },
}

let wanted = { id: null, vol: 0.5 }
let muted = false

/** Choose the ambience (null = silence). While muted it is remembered but not played. */
export function setAmbient(id, vol = 0.5) {
  wanted = { id, vol }
  apply()
}

/** Some worlds (beach, rain) mute the ambience entirely; music is unaffected. */
export function muteAmbient(on) {
  muted = !!on
  apply()
}

function apply() {
  const id = muted ? null : wanted.id
  const vol = wanted.vol
  const ctx = getContext()
  const bus = getAmbientBus()
  if (!ctx || !bus) return
  if (current && current.id === id) {
    current.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.3)
    return
  }
  stopCurrent(ctx)
  if (!id || !builders[id]) return
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(bus)
  const nodes = []
  const timers = []
  builders[id](ctx, gain, nodes, timers)
  gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.8)
  current = { id, gain, nodes, timers }
}

function stopCurrent(ctx) {
  if (!current) return
  const old = current
  current = null
  old.timers.forEach(clearInterval)
  old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4)
  setTimeout(() => {
    old.nodes.forEach((n) => {
      try {
        n.stop?.()
      } catch {
        /* already stopped */
      }
      n.disconnect()
    })
    old.gain.disconnect()
  }, 2500)
}

