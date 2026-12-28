import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

const { clamp, damp } = THREE.MathUtils

/**
 * First-person "look around": drag (mouse or finger) turns the head, a resting mouse
 * leans the view slightly, and after a few quiet seconds the gaze drifts back ahead.
 * Call `update(dt)` once per frame, then read `look.current.yaw / pitch` (radians).
 */
export function useFppLook({ maxYaw = 1.1, maxPitch = 0.45, recenterAfter = 6 } = {}) {
  const gl = useThree((s) => s.gl)
  const look = useRef({ yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, hx: 0, hy: 0, drag: null, quiet: 0 })

  useEffect(() => {
    const dom = gl.domElement
    const s = look.current
    const down = (e) => {
      if (e.button !== undefined && e.button !== 0) return
      s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: s.tYaw, pitch: s.tPitch }
      s.quiet = 0
    }
    const move = (e) => {
      if (e.pointerType === 'mouse') {
        s.hx = (e.clientX / window.innerWidth) * 2 - 1
        s.hy = (e.clientY / window.innerHeight) * 2 - 1
      }
      if (!s.drag || s.drag.id !== e.pointerId) return
      // a full-screen drag turns the head about 140°
      const k = 2.4 / Math.max(window.innerWidth, 320)
      s.tYaw = clamp(s.drag.yaw + (e.clientX - s.drag.x) * k, -maxYaw, maxYaw)
      s.tPitch = clamp(s.drag.pitch + (e.clientY - s.drag.y) * k, -maxPitch, maxPitch)
      s.quiet = 0
    }
    const up = (e) => {
      if (s.drag && s.drag.id === e.pointerId) s.drag = null
    }
    const leave = () => {
      s.hx = 0
      s.hy = 0
    }
    dom.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    document.addEventListener('mouseleave', leave)
    return () => {
      dom.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.removeEventListener('mouseleave', leave)
    }
  }, [gl, maxYaw, maxPitch])

  const update = (dt) => {
    const s = look.current
    if (!s.drag) {
      s.quiet += dt
      if (s.quiet > recenterAfter) {
        s.tYaw = damp(s.tYaw, 0, 0.5, dt)
        s.tPitch = damp(s.tPitch, 0, 0.5, dt)
      }
    }
    s.yaw = damp(s.yaw, s.tYaw - s.hx * 0.07, 5, dt)
    s.pitch = damp(s.pitch, s.tPitch - s.hy * 0.045, 5, dt)
  }

  return { look, update }
}

/**
 * Puts a perspective camera into first-person mode for the life of a world.
 * Phones held upright get a taller field of view so the scene is not cropped to a sliver.
 */
export function useFppCamera({ fov, portraitFov = fov + 16, near = 0.05, far = 400 }) {
  const camera = useThree((s) => s.camera)
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height))
  const lens = aspect < 0.8 ? portraitFov : aspect < 1.1 ? (fov + portraitFov) / 2 : fov
  useEffect(() => {
    const prev = { fov: camera.fov, near: camera.near, far: camera.far }
    camera.fov = lens
    camera.near = near
    camera.far = far
    camera.rotation.order = 'YXZ'
    camera.updateProjectionMatrix()
    return () => {
      Object.assign(camera, prev)
      camera.rotation.order = 'XYZ'
      camera.updateProjectionMatrix()
    }
  }, [camera, lens, near, far])
  return camera
}

/** Small deterministic random generator so a world looks the same on every visit. */
export function rng(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
