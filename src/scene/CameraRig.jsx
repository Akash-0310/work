import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useApp } from '../store/useApp'
import { CAM_Y, layoutFor, live, TARGET_Y } from './live'

const TURN_PITCH = Math.PI / 6 // 30°

/**
 * Hand-built camera rig: dragging turns the centrepiece (Turntable) rather than the camera,
 * wheel / pinch to zoom, gentle pointer parallax, slow auto-orbit in cinematic mode.
 */
export default function CameraRig() {
  const { camera, gl, size } = useThree()
  const s = useRef({ az: 0, el: 0, zoom: 1, pull: 1, taz: 0, tel: 0, tzoom: 1, px: 0, py: 0, lastInput: 0 })
  const pointers = useRef(new Map())
  const pinch = useRef(0)

  useEffect(() => {
    const dom = gl.domElement
    const st = s.current
    // which thing a drag turns is decided where it starts: on the moon, or anywhere else
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const startsOnMoon = (e) => {
      const moon = live.moonMesh
      if (!moon) return false
      const r = dom.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      return ray.intersectObject(moon, false).length > 0
    }
    const down = (e) => {
      const turn = startsOnMoon(e) ? live.moonTurn : live.turn
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, turn })
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()]
        pinch.current = Math.hypot(a.x - b.x, a.y - b.y)
      }
      turn.vyaw = 0 // touching stops its spin
    }
    const move = (e) => {
      const w = window.innerWidth
      const h = window.innerHeight
      if (e.pointerType === 'mouse') {
        st.px = (e.clientX / w) * 2 - 1
        st.py = (e.clientY / h) * 2 - 1
      }
      const p = pointers.current.get(e.pointerId)
      if (!p) return
      if (pointers.current.size === 2) {
        p.x = e.clientX
        p.y = e.clientY
        const [a, b] = [...pointers.current.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch.current) st.tzoom = THREE.MathUtils.clamp(st.tzoom * (pinch.current / d), 0.6, 1.45)
        pinch.current = d
      } else {
        // one finger / mouse drag turns the centrepiece or the moon (see Turntable), not the camera
        const turn = p.turn
        const dyaw = ((e.clientX - p.x) / w) * 3.2
        const dt = Math.max((e.timeStamp - (p.t ?? e.timeStamp - 16)) / 1000, 0.008)
        turn.yaw += dyaw
        turn.vyaw = THREE.MathUtils.lerp(turn.vyaw, dyaw / dt, 0.35)
        turn.pitch = THREE.MathUtils.clamp(turn.pitch + ((e.clientY - p.y) / h) * 2.2, -TURN_PITCH, TURN_PITCH)
        turn.dragging = true
        p.x = e.clientX
        p.y = e.clientY
        p.t = e.timeStamp
      }
      st.lastInput = performance.now()
    }
    const up = (e) => {
      const p = pointers.current.get(e.pointerId)
      // a finger that stopped before lifting should not fling
      if (p) {
        if (e.timeStamp - (p.t ?? 0) > 90) p.turn.vyaw = 0
        p.turn.dragging = false
      }
      pointers.current.delete(e.pointerId)
      if (pointers.current.size < 2) pinch.current = 0
    }
    const wheel = (e) => {
      e.preventDefault()
      // in proportion to the scroll: a mouse notch is one step (~8%), a trackpad's many
      // small events add up to a smooth glide instead of a full step each
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1
      const px = THREE.MathUtils.clamp(e.deltaY * unit * (e.ctrlKey ? 6 : 1), -240, 240) // ctrl: trackpad pinch
      st.tzoom = THREE.MathUtils.clamp(st.tzoom * Math.exp(px * 0.0008), 0.6, 1.45)
      st.lastInput = performance.now()
    }
    dom.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    dom.addEventListener('wheel', wheel, { passive: false })
    return () => {
      dom.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      dom.removeEventListener('wheel', wheel)
    }
  }, [gl, camera])

  const target = useRef(new THREE.Vector3())
  const layoutCache = useRef({ aspect: 0, layout: null })

  useFrame((state, dt) => {
    const st = s.current
    const { cinematic, gallery } = useApp.getState()
    const aspect = size.width / size.height
    if (layoutCache.current.aspect !== aspect) layoutCache.current = { aspect, layout: layoutFor(aspect) }
    const layout = layoutCache.current.layout
    if (Math.abs(camera.fov - layout.fov) > 0.01) {
      camera.fov = THREE.MathUtils.damp(camera.fov, layout.fov, 4, dt)
      camera.updateProjectionMatrix()
    }
    const idle = performance.now() - st.lastInput > 6000
    const t = state.clock.elapsedTime
    let az = st.taz
    let el = st.tel
    if (idle && pointers.current.size === 0) {
      // drift back home so the moon is always one glance away
      st.taz = THREE.MathUtils.damp(st.taz, 0, 0.5, dt)
      st.tel = THREE.MathUtils.damp(st.tel, 0, 0.5, dt)
    }
    if (cinematic) {
      az += Math.sin(t * 0.06) * 0.55 * live.intensity
      el += Math.sin(t * 0.045) * 0.08
    }
    // memories in 3D: the whole night slowly turns a full circle around the rose (one turn ≈ 36 s),
    // easing in, and gliding back to the nearest "home" angle when they close
    const spinning = gallery.open && gallery.mode !== 'slideshow' && useApp.getState().settings.gallerySpin !== false
    st.spinV = THREE.MathUtils.damp(st.spinV || 0, spinning ? (Math.PI * 2) / 36 : 0, 0.8, dt)
    if (spinning) st.spin = (st.spin || 0) + st.spinV * dt
    else if (st.spin) {
      const home = Math.round(st.spin / (Math.PI * 2)) * Math.PI * 2
      st.spin = THREE.MathUtils.damp(st.spin, home, 0.9, dt)
      if (Math.abs(st.spin - home) < 1e-3) {
        st.spin = 0
        st.az -= home // same view, angle unwound without turning back
      }
    }
    az += st.spin || 0

    const galleryPull = gallery.open && gallery.mode === 'orbit' ? 1.22 : 1
    st.az = THREE.MathUtils.damp(st.az, az + st.px * 0.06, 2.2, dt)
    st.el = THREE.MathUtils.damp(st.el, el - st.py * 0.035, 2.2, dt)
    // your own zoom follows the hand closely; the scene's own moves stay slow
    st.zoom = THREE.MathUtils.damp(st.zoom, st.tzoom, 9, dt)
    st.pull = THREE.MathUtils.damp(st.pull, galleryPull * (cinematic ? 1.05 + Math.sin(t * 0.08) * 0.05 : 1), 2, dt)

    const R = layout.radius * st.zoom * st.pull
    const baseEl = Math.atan2(CAM_Y - TARGET_Y, layout.radius)
    const e = baseEl + st.el
    target.current.set(0, TARGET_Y + (galleryPull > 1 ? 0.15 : 0), 0)
    camera.position.set(
      target.current.x + Math.sin(st.az) * Math.cos(e) * R,
      target.current.y + Math.sin(e) * R,
      target.current.z + Math.cos(st.az) * Math.cos(e) * R,
    )
    camera.lookAt(target.current)
  })

  return null
}
