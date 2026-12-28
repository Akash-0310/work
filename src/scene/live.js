import * as THREE from 'three'

// Mutable, per-frame scene state shared by all 3D components. Colours here are
// passed by reference into shader uniforms, so lerping them animates everything.
export const live = {
  zenith: new THREE.Color('#02030a'),
  mid: new THREE.Color('#081233'),
  horizon: new THREE.Color('#2b1850'),
  fog: new THREE.Color('#0a0f26'),
  accent: new THREE.Color('#6c5ce7'),
  moodSky: new THREE.Color('#1a0f35'),
  particle: new THREE.Color('#ffd1dc'),
  glow: new THREE.Color('#ffb3c6'),
  intensity: 1,
  moonPos: new THREE.Vector3(15, 8, -46),
  moonGlow: 1, // animated brightness multiplier
  bloom: 0.9, // rose openness (0.9 rest, 1.1 tapped)
  time: 0,
  // drag-to-turn: yaw is endless, pitch is held within ±30°. The centrepiece and
  // the moon turn separately: a drag that starts on the moon turns only the moon.
  turn: { yaw: 0, pitch: 0, vyaw: 0, dragging: false, shownYaw: 0, shownPitch: 0 },
  moonTurn: { yaw: 0, pitch: 0, vyaw: 0, dragging: false, shownYaw: 0, shownPitch: 0 },
  moonMesh: null, // set by Moon, so a drag can tell whether it started on it
}

export function layoutFor(aspect) {
  const portrait = aspect < 0.85
  const fov = portrait ? 64 : aspect < 1.25 ? 56 : 50
  const radius = portrait ? 8.6 : aspect < 1.25 ? 7.6 : 7
  const halfH = THREE.MathUtils.degToRad(fov / 2)
  const halfW = Math.atan(Math.tan(halfH) * aspect)
  // camera sits at (0, CAM_Y, radius) looking at TARGET → derive where the moon
  // should be so it lands in the upper-right of the frame on any screen shape,
  // but never so low that it sinks into the horizon.
  const pitch = Math.atan2(TARGET_Y - CAM_Y, radius)
  const el = Math.max(pitch + halfH * (portrait ? 0.68 : 0.72), portrait ? 0.2 : 0.12)
  const az = halfW * (portrait ? 0.34 : 0.46)
  const d = 52
  const moonPos = new THREE.Vector3(
    Math.sin(az) * Math.cos(el) * d,
    CAM_Y + Math.sin(el) * d,
    radius - Math.cos(az) * Math.cos(el) * d,
  )
  return { fov, radius, moonPos, portrait }
}

export const CAM_Y = 1.2
export const TARGET_Y = -0.25
