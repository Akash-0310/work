import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { heightAt, R, rng } from './layout'

// Butterflies that wander over the garden and rest on its flowers, after Her Garden
// by Arpita Tech AI (see public/garden/CREDIT.txt). They live in the island's own space.

const PATTERNS = [
  { base: '#3f8cf0', edge: '#0d1a3a', spots: '#bfe0ff', vein: '#173a7a' },
  { base: '#f58cc0', edge: '#5a1a3a', spots: '#ffe0f0', vein: '#8a2a5a' },
  { base: '#f28a1c', edge: '#1a1208', spots: '#ffffff', vein: '#2a1a08' },
  { base: '#a86ae0', edge: '#2a1040', spots: '#f0d8ff', vein: '#4a2a7a' },
  { base: '#f7d21e', edge: '#7a5a08', spots: '#fff6b0', vein: '#a07a10' },
  { base: '#f6f2ea', edge: '#3a3a3a', spots: '#222222', vein: '#9a9a9a' },
]

/** One pair of wing lobes, painted at 256 px; the body edge is x = 0. */
function wingTexture(p) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.scale(2, 2)
  const shape = new Path2D()
  shape.moveTo(4, 64)
  shape.bezierCurveTo(30, 0, 120, -6, 122, 30)
  shape.bezierCurveTo(124, 52, 80, 62, 70, 66)
  shape.bezierCurveTo(108, 78, 104, 122, 70, 124)
  shape.bezierCurveTo(40, 126, 18, 92, 4, 66)
  shape.closePath()
  g.clip(shape)
  const grd = g.createRadialGradient(10, 64, 4, 10, 64, 130)
  grd.addColorStop(0, p.vein)
  grd.addColorStop(0.25, p.base)
  grd.addColorStop(0.8, p.base)
  grd.addColorStop(1, p.edge)
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = p.vein
  g.lineWidth = 2
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4
    g.beginPath()
    g.moveTo(6, 64)
    g.quadraticCurveTo(50 + Math.cos(a) * 20, 64 + Math.sin(a) * 30, 6 + Math.cos(a) * 120, 64 + Math.sin(a) * 70)
    g.stroke()
  }
  g.lineWidth = 9
  g.strokeStyle = p.edge
  g.stroke(shape)
  g.fillStyle = p.spots
  for (const [x, y, r] of [[104, 26, 5], [92, 16, 4], [112, 40, 4], [80, 108, 5], [94, 98, 3]]) {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function Butterfly({ seed, heads, wing, clock }) {
  const root = useRef()
  const left = useRef()
  const right = useRef()
  const mat = useMemo(() => {
    const map = wingTexture(PATTERNS[seed % PATTERNS.length])
    return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.55, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 })
  }, [seed])
  useEffect(
    () => () => {
      mat.map.dispose()
      mat.dispose()
    },
    [mat],
  )
  const st = useMemo(() => {
    const rand = rng(seed * 13 + 5)
    const a = rand() * Math.PI * 2
    const pos = new THREE.Vector3(Math.cos(a) * 3, 2 + rand(), Math.sin(a) * 3)
    return { rand, state: 'fly', timer: 5 + rand() * 8, pos, vel: new THREE.Vector3(), target: pos.clone(), flower: null, phase: rand() * 10, speed: 0.55 + rand() * 0.4, freq: 8 + rand() * 5, step: new THREE.Vector3() }
  }, [seed])

  const wander = () => {
    const a = st.rand() * Math.PI * 2
    const d = Math.sqrt(st.rand()) * R * 1.15
    const x = Math.cos(a) * d
    const z = Math.sin(a) * d
    st.target.set(x, Math.max(0, heightAt(x, z)) + 0.9 + st.rand() * 0.9, z)
  }

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = clock.current.t
    const show = clock.current.fade * THREE.MathUtils.smoothstep(t, 4 + seed * 0.4, 5.5 + seed * 0.4)
    root.current.visible = show > 0.01
    if (!root.current.visible) return
    root.current.scale.setScalar(0.19 * show * (0.85 + (seed % 3) * 0.12))
    st.timer -= dt
    if (st.state === 'rest') {
      left.current.rotation.z = 0.2 + 1.2 * (0.5 + 0.5 * Math.sin(t * 1.6 + st.phase))
      if (st.timer < 0) {
        st.state = 'fly'
        st.timer = 6 + st.rand() * 10
        st.vel.set(st.rand() - 0.5, 1.1, st.rand() - 0.5)
        wander()
      }
    } else {
      if (st.state === 'fly') {
        if (st.pos.distanceTo(st.target) < 0.4) wander()
        if (st.timer < 0) {
          st.flower = heads[Math.floor(st.rand() * heads.length)]
          st.target.set(st.flower.x, st.flower.y + 0.03, st.flower.z)
          st.state = 'land'
        }
      }
      const step = st.step.copy(st.target).sub(st.pos)
      const dist = step.length()
      if (st.state === 'land' && dist < 0.07) {
        st.state = 'rest'
        st.timer = 3 + st.rand() * 5
      }
      step.normalize().multiplyScalar(st.state === 'land' ? Math.min(st.speed, dist * 1.6 + 0.15) : st.speed)
      const flutter = st.state === 'land' ? Math.min(1, dist) : 1
      step.x += Math.sin(t * 2.3 + st.phase) * 0.3 * flutter
      step.y += Math.sin(t * 3.1 + st.phase * 2) * 0.25 * flutter
      step.z += Math.cos(t * 1.9 + st.phase) * 0.3 * flutter
      st.vel.lerp(step, 1 - Math.exp(-dt * 2.5))
      st.pos.addScaledVector(st.vel, dt)
      st.phase += dt * st.freq
      root.current.rotation.set(-st.vel.y * 0.25, Math.atan2(st.vel.x, st.vel.z), 0, 'YXZ')
      left.current.rotation.z = 0.25 + 1.05 * (0.5 + 0.5 * Math.sin(st.phase))
    }
    root.current.position.copy(st.pos)
    if (st.state !== 'rest') root.current.position.y += Math.sin(st.phase) * 0.03
    right.current.rotation.z = -left.current.rotation.z
  })

  return (
    <group ref={root} visible={false}>
      <group ref={left}>
        <mesh geometry={wing} material={mat} />
      </group>
      <group ref={right}>
        <mesh geometry={wing} material={mat} scale={[-1, 1, 1]} />
      </group>
      <mesh rotation-x={Math.PI / 2}>
        <capsuleGeometry args={[0.05, 0.5, 4, 8]} />
        <meshStandardMaterial color="#2a2018" roughness={0.8} />
      </mesh>
    </group>
  )
}

export default function Butterflies({ count = 7, heads, clock }) {
  const wing = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1)
    g.translate(0.5, 0, 0) // hinged at the body
    g.rotateX(Math.PI / 2) // forewing toward the head
    return g
  }, [])
  useEffect(() => () => wing.dispose(), [wing])
  return Array.from({ length: count }, (_, i) => <Butterfly key={i} seed={i + 1} heads={heads} wing={wing} clock={clock} />)
}
