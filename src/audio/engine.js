// Single shared audio engine.
//   <audio> → source → fade → analyser → volume → master → speakers
//   ambient bus (synthesised rain / wind / crickets / waves) → master
// The analyser feeds `levels`, which the 3D scene reads every frame.

export const el = typeof Audio !== 'undefined' ? new Audio() : null
if (el) {
  el.preload = 'auto'
  el.crossOrigin = 'anonymous'
}

/** The element used for music. */
export const activeEl = () => el

let ctx = null
let fade, volume, analyser, master, ambientBus, freq
export const levels = { bass: 0, mid: 0, high: 0, level: 0, beat: 0, active: false }

let musicVol = 0.8

export function getContext() {
  return ctx
}
export function getAmbientBus() {
  return ambientBus
}

/** Must be called from a user gesture (the ENTER button) to satisfy autoplay rules. */
export async function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return false
    ctx = new AC()
    const src = ctx.createMediaElementSource(el)
    fade = ctx.createGain()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.82
    volume = ctx.createGain()
    master = ctx.createGain()
    ambientBus = ctx.createGain()
    src.connect(fade)
    fade.connect(analyser)
    analyser.connect(volume)
    volume.connect(master)
    ambientBus.connect(master)
    master.connect(ctx.destination)
    freq = new Uint8Array(analyser.frequencyBinCount)
    volume.gain.value = musicVol * musicVol
  }
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
  return true
}

export function setMusicVolume(v) {
  musicVol = v
  if (volume) volume.gain.setTargetAtTime(v * v, ctx.currentTime, 0.05)
  else if (el) el.volume = v
}

/** Smooth gain ramp on the active music output (used for crossfading between songs). */
export function fadeMusic(to, seconds = 0.6) {

  if (!fade) return Promise.resolve()
  const t = ctx.currentTime
  fade.gain.cancelScheduledValues(t)
  fade.gain.setValueAtTime(fade.gain.value, t)
  fade.gain.linearRampToValueAtTime(to, t + seconds)
  return new Promise((r) => setTimeout(r, seconds * 1000))
}

let avg = 0
/** Called once per animation frame by the scene. */
export function sampleLevels() {
  if (!analyser || el.paused) {
    levels.bass *= 0.92
    levels.mid *= 0.92
    levels.high *= 0.92
    levels.level *= 0.92
    levels.beat *= 0.9
    levels.active = false
    return levels
  }
  analyser.getByteFrequencyData(freq)
  const band = (a, b) => {
    let s = 0
    for (let i = a; i < b; i++) s += freq[i]
    return s / ((b - a) * 255)
  }
  // 512 fft @ 44.1k → ~86 Hz per bin
  const bass = band(1, 4)
  const mid = band(4, 32)
  const high = band(32, 120)
  const level = bass * 0.5 + mid * 0.35 + high * 0.15
  const k = 0.35
  levels.bass += (bass - levels.bass) * k
  levels.mid += (mid - levels.mid) * k
  levels.high += (high - levels.high) * k
  levels.level += (level - levels.level) * k
  // simple onset detector for gentle "pulses"
  avg += (bass - avg) * 0.04
  if (bass > avg * 1.25 && bass > 0.35) levels.beat = 1
  else levels.beat *= 0.9
  levels.active = true
  return levels
}

