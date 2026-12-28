import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { live, TARGET_Y } from './live'

/**
 * Turns its children with the drag gesture (CameraRig writes live.turn; a drag
 * that starts on the moon turns the moon instead, through live.moonTurn):
 * left/right spins them endlessly, with momentum after a flick; up/down tilts
 * them toward or away from you, up to 30°. They turn about the middle of the
 * view, so the centrepiece stays in place while the moon and lake stay still.
 */
/** Advance one drag-turn state (live.turn or live.moonTurn): momentum, then smoothing. */
export function stepTurn(t, dt) {
  if (!t.dragging) {
    t.yaw += t.vyaw * dt
    t.vyaw = THREE.MathUtils.damp(t.vyaw, 0, 1.6, dt)
  }
  t.shownYaw = THREE.MathUtils.damp(t.shownYaw, t.yaw, 12, dt)
  t.shownPitch = THREE.MathUtils.damp(t.shownPitch, t.pitch, 10, dt)
}

export default function Turntable({ children, pivotY = TARGET_Y }) {
  const ref = useRef()
  useFrame((_, dt) => {
    const t = live.turn
    stepTurn(t, dt)
    ref.current.rotation.set(t.shownPitch, t.shownYaw, 0)
  }, -1) // before the centrepiece's own frame work, which reads its world matrix
  return (
    <group ref={ref} position={[0, pivotY, 0]}>
      <group position={[0, -pivotY, 0]}>{children}</group>
    </group>
  )
}
