import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { live, TARGET_Y } from './live'

/**
 * Turns its children with the drag gesture (CameraRig writes live.turn):
 * left/right spins them endlessly, with momentum after a flick; up/down tilts
 * them toward or away from you, up to 30°. They turn about the middle of the
 * view, so the centrepiece stays in place while the moon and lake stay still.
 */
export default function Turntable({ children, pivotY = TARGET_Y }) {
  const ref = useRef()
  const shown = useRef({ yaw: 0, pitch: 0 })
  useFrame((_, dt) => {
    const t = live.turn
    if (!t.dragging) {
      t.yaw += t.vyaw * dt
      t.vyaw = THREE.MathUtils.damp(t.vyaw, 0, 1.6, dt)
    }
    const s = shown.current
    s.yaw = THREE.MathUtils.damp(s.yaw, t.yaw, 12, dt)
    s.pitch = THREE.MathUtils.damp(s.pitch, t.pitch, 10, dt)
    ref.current.rotation.set(s.pitch, s.yaw, 0)
    t.shownYaw = s.yaw // the moon turns with the same gesture
    t.shownPitch = s.pitch
  }, -1) // before the centrepiece's own frame work, which reads its world matrix
  return (
    <group ref={ref} position={[0, pivotY, 0]}>
      <group position={[0, -pivotY, 0]}>{children}</group>
    </group>
  )
}
