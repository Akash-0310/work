import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { live } from './live'

const frag = /* glsl */ `
uniform float uAlpha, uSeed, uHead;
uniform vec3 uColor, uTint;
varying vec2 vUv;
float h(float x){ return fract(sin(x * 91.7 + uSeed) * 43758.5); }
void main(){
  float x = vUv.x;                       // 0 = tail end, 1 = head
  float w = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float tail = pow(x, 2.2);
  // the trail breaks into glittering fragments toward its end
  float seg = floor(x * 46.0);
  float glitter = mix(0.35 + 0.65 * step(0.45, h(seg)), 1.0, smoothstep(0.55, 0.9, x));
  float core = tail * pow(w, 4.0) * glitter;
  float glow = tail * pow(w, 1.4) * 0.35;
  float head = exp(-pow((1.0 - x) * 22.0, 2.0)) * uHead * pow(w, 2.0);
  float a = (core + glow + head) * uAlpha;
  vec3 col = mix(uTint, uColor, smoothstep(0.2, 0.95, x));
  gl_FragColor = vec4(col * a * 2.4, a);
}`
const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`

const DEPTH = 60
const SLOTS = 8
const WHITE = new THREE.Color('#fff6fb')

/** Streaks drawn on a camera-locked layer far away, so they always cross the visible sky. */
export default function ShootingStars({ enabled }) {
  const group = useRef()
  const camera = useThree((s) => s.camera)
  const meshes = useRef([])
  const state = useMemo(
    () =>
      Array.from({ length: SLOTS }, () => ({
        active: false,
        t: 0,
        delay: 0,
        dur: 1,
        from: new THREE.Vector2(),
        dir: new THREE.Vector2(),
        len: 10,
        width: 0.2,
        dist: 30,
        big: false,
      })),
    [],
  )
  const nextAt = useRef(1.5)
  const uniforms = useMemo(
    () =>
      Array.from({ length: SLOTS }, () => ({
        uAlpha: { value: 0 },
        uSeed: { value: 0 },
        uHead: { value: 2.5 },
        uColor: { value: new THREE.Color('#fff4fb') },
        uTint: { value: new THREE.Color('#b9a8ff') },
      })),
    [],
  )

  const launch = (slot, halfW, halfH, base, delay) => {
    const big = base?.big ?? Math.random() < 0.3
    const leftToRight = base ? base.ltr : Math.random() < 0.6
    slot.active = true
    slot.t = 0
    slot.delay = delay
    slot.big = big
    slot.dur = big ? 1.6 + Math.random() * 0.8 : 0.9 + Math.random() * 0.7
    const fx = (leftToRight ? -1 : 1) * halfW * (0.1 + Math.random() * 0.85)
    const fy = halfH * (0.25 + Math.random() * 0.7)
    slot.from.set(base ? base.x + (Math.random() - 0.5) * halfW * 0.5 : fx, base ? base.y + (Math.random() - 0.5) * halfH * 0.3 : fy)
    const slope = base ? base.slope : -(0.2 + Math.random() * 0.45)
    slot.dir.set(leftToRight ? 1 : -1, slope).normalize()
    slot.dist = halfW * (big ? 0.9 + Math.random() * 0.6 : 0.5 + Math.random() * 0.6)
    slot.len = big ? 22 + Math.random() * 16 : 10 + Math.random() * 12
    slot.width = big ? 0.55 + Math.random() * 0.25 : 0.22 + Math.random() * 0.14
    return { ltr: leftToRight, x: slot.from.x, y: slot.from.y, slope, big: false }
  }

  useFrame((s, dt) => {
    const g = group.current
    g.position.copy(camera.position)
    g.quaternion.copy(camera.quaternion)
    const t = s.clock.elapsedTime
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * DEPTH
    const halfW = halfH * camera.aspect

    if (enabled && t > nextAt.current) {
      const free = state.filter((x) => !x.active)
      if (free.length) {
        const base = launch(free[0], halfW, halfH, null, 0)
        // now and then a small meteor shower: parallel streaks a beat apart
        if (Math.random() < 0.22) {
          const extra = Math.min(free.length - 1, 2 + Math.floor(Math.random() * 3))
          for (let k = 1; k <= extra; k++) launch(free[k], halfW, halfH, base, k * (0.18 + Math.random() * 0.3))
        }
      }
      nextAt.current = t + 1.6 + Math.random() * 4.2
    }

    state.forEach((st, i) => {
      const m = meshes.current[i]
      if (!m) return
      if (!st.active) {
        m.visible = false
        return
      }
      if (st.delay > 0) {
        st.delay -= dt
        m.visible = false
        return
      }
      st.t += dt
      const k = st.t / st.dur
      if (k >= 1) {
        st.active = false
        m.visible = false
        return
      }
      const eased = 1 - Math.pow(1 - k, 1.5)
      const hx = st.from.x + st.dir.x * st.dist * eased
      const hy = st.from.y + st.dir.y * st.dist * eased
      const grow = Math.min(1, k * 3.5)
      m.visible = true
      // plane spans x ∈ [-0.5, 0.5]; uv.x = 1 at the head
      m.position.set(hx - (st.dir.x * st.len * grow) / 2, hy - (st.dir.y * st.len * grow) / 2, -DEPTH)
      m.rotation.z = Math.atan2(st.dir.y, st.dir.x)
      m.scale.set(st.len * grow, st.width, 1)
      const u = uniforms[i]
      u.uAlpha.value = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (st.big ? 1.25 : 0.95)
      u.uHead.value = st.big ? 4.5 : 2.5
      u.uSeed.value = i * 13.1
      u.uTint.value.copy(live.glow).lerp(WHITE, st.big ? 0.15 : 0.5)
    })
  })

  return (
    <group ref={group}>
      {uniforms.map((u, i) => (
        <mesh key={i} ref={(el) => (meshes.current[i] = el)} visible={false} renderOrder={-8} frustumCulled={false}>
          <planeGeometry args={[1, 1]} />
          <shaderMaterial vertexShader={vert} fragmentShader={frag} uniforms={u} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  )
}
