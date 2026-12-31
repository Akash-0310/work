// The garden: a small island of real-looking flowers floating over the lake. It grows from the
// middle outward, then every flower turns into its glowing night twin at its own moment.
// The flowers, their light, the grass, fireflies and butterflies come from Her Garden by
// Arpita Tech AI (see public/garden/CREDIT.txt); the island is made here.
// It keeps the rose's manners: tap for a note, music makes it glow.
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../../audio/engine'
import { nextNote } from '../../lib/notes'
import { useApp } from '../../store/useApp'
import { layoutFor, live } from '../live'
import { glowTexture } from '../rose/textures'
import Butterflies from './Butterflies'
import { heightAt, noise2, plant, rimAt, rng, R, sow, TEX_W } from './layout'
import { FLOWER_FS, FLOWER_VS, FLY_FS, FLY_VS, GRASS_FS, GRASS_VS } from './shaders'

const BASE_Y = -1.3 // the rim, in scene units
const HEART_TIME = 9 // seconds the fireflies spend on a heart, there and back
// ?roset=12 starts the clock at 12 s, as for the code sculptures
const START = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('roset')) || 0
const url = (f) => `${import.meta.env.BASE_URL}garden/${f}`

/** The island: a mossy mound on top, broken rock tapering to a point below. */
function islandGeometry() {
  const AROUND = 200
  const TOP = 26
  const UNDER = 44
  const rows = TOP + UNDER
  const pos = []
  const col = []
  const c = new THREE.Color()
  const moss = new THREE.Color('#1d3312')
  const soil = new THREE.Color('#4a3222')
  const rock = new THREE.Color('#8d8798')
  const deep = new THREE.Color('#56516a')
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= AROUND; i++) {
      const a = ((i % AROUND) / AROUND) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const rim = rimAt(a)
      if (j <= TOP) {
        const r = (rim * j) / TOP
        pos.push(ca * r, heightAt(ca * r, sa * r) * (j === TOP ? 0.6 : 1) - 0.01, sa * r)
        c.copy(moss).multiplyScalar(0.7 + 0.6 * noise2(ca * r * 5, sa * r * 5))
      } else {
        const k = (j - TOP) / UNDER
        // ledges: the width falls in uneven steps, and big and small lumps break the outline
        const ledge = k + 0.045 * Math.sin(k * 24 + 2 * noise2(ca * 1.5 + 4, sa * 1.5))
        const lump = (noise2(ca * 2.6 + 11, sa * 2.6 + k * 5) - 0.5) * 0.75 + (noise2(ca * 7 + k * 3, sa * 7 + k * 13) - 0.5) * 0.4 + (noise2(ca * 19, sa * 19 + k * 34) - 0.5) * 0.16
        const r = rim * Math.max(0, (1 - Math.min(1, ledge)) ** 0.8) * (1 + lump * Math.min(1, k * 5)) * (1 - 0.05 * Math.min(1, k * 14))
        const y = -0.03 - 1.5 * k ** 1.15 - (noise2(ca * 3 + 2, sa * 3) - 0.35) * 0.5 * k
        pos.push(ca * r, y, sa * r)
        c.copy(soil).lerp(rock, THREE.MathUtils.smoothstep(k, 0.05, 0.22)).lerp(deep, k * 0.8)
        c.multiplyScalar(0.65 + 0.7 * noise2(ca * 9 + k * 11, sa * 9 - k * 7))
      }
      col.push(c.r, c.g, c.b)
    }
  const index = []
  const w = AROUND + 1
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < AROUND; i++) {
      const p = j * w + i
      index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  // the first and last column are the same place: share their normals so no seam shows
  const n = g.attributes.normal
  const v = new THREE.Vector3()
  const u = new THREE.Vector3()
  for (let j = 0; j <= rows; j++) {
    const p = j * w
    v.fromBufferAttribute(n, p).add(u.fromBufferAttribute(n, p + AROUND)).normalize()
    n.setXYZ(p, v.x, v.y, v.z)
    n.setXYZ(p + AROUND, v.x, v.y, v.z)
  }
  return g
}

/**
 * The flowers: one card each, in two passes. First the solid petals, near to far, so whatever
 * they hide is skipped; then only the soft edges, far to near, so they blend cleanly.
 */
function makeFlowers(day, dark, shared) {
  const { facts, rows, count, heads } = plant()
  const tex = new THREE.DataTexture(facts, TEX_W, rows * 5, THREE.RGBAFormat, THREE.FloatType)
  tex.needsUpdate = true
  const uniforms = { ...shared, uFacts: { value: tex }, uRows: { value: rows }, uDay: { value: day }, uDark: { value: dark } }
  const pass = (solid) => {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const ids = new THREE.InstancedBufferAttribute(new Float32Array(count), 1)
    ids.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aId', ids)
    g.instanceCount = count
    const mat = new THREE.ShaderMaterial({
      vertexShader: FLOWER_VS,
      fragmentShader: FLOWER_FS,
      defines: solid ? { SOLID: 1 } : {},
      uniforms,
      transparent: !solid,
      depthWrite: solid,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    const mesh = new THREE.Mesh(g, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = solid ? -12 : 2 // solid ones before even the lake and sky, which they cover
    mesh.raycast = () => {}
    return { mesh, ids, dispose: () => [g, mat].forEach((d) => d.dispose()) }
  }
  const solid = pass(true)
  const edges = pass(false)
  const far = new Float32Array(count)
  const order = Array.from({ length: count }, (_, i) => i)
  const sort = (eye) => {
    for (let i = 0; i < count; i++) far[i] = (facts[i * 4] - eye.x) ** 2 + (facts[i * 4 + 1] - eye.y) ** 2 + (facts[i * 4 + 2] - eye.z) ** 2
    order.sort((a, b) => far[b] - far[a])
    edges.ids.array.set(order)
    for (let i = 0; i < count; i++) solid.ids.array[i] = order[count - 1 - i]
    edges.ids.needsUpdate = solid.ids.needsUpdate = true
  }
  return { solid: solid.mesh, edges: edges.mesh, heads, sort, dispose: () => [solid, edges, tex].forEach((d) => d.dispose()) }
}

function makeGrass(blades, shared) {
  const SEG = 5
  const pos = []
  const index = []
  for (let i = 0; i <= SEG; i++) pos.push(-0.5, i / SEG, 0, 0.5, i / SEG, 0)
  for (let i = 0; i < SEG; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const { root, shape } = sow(blades)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(root, 4))
  g.setAttribute('aShape', new THREE.InstancedBufferAttribute(shape, 4))
  g.instanceCount = blades
  const mat = new THREE.ShaderMaterial({ vertexShader: GRASS_VS, fragmentShader: GRASS_FS, uniforms: shared, side: THREE.DoubleSide, toneMapped: false })
  const mesh = new THREE.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.layers.set(1) // left out of the lake's mirror, which sees the island from below
  mesh.raycast = () => {}
  return { mesh, dispose: () => [g, mat].forEach((d) => d.dispose()) }
}

function makeFireflies(shared, count = 460) {
  const rand = rng(77)
  const pos = new Float32Array(count * 3)
  const seed = new Float32Array(count * 4)
  const heart = new Float32Array(count * 3)
  const joins = 230
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * R * 1.25
    pos.set([Math.cos(a) * r, 0.25 + rand() ** 1.5 * 2.3, Math.sin(a) * r], i * 3)
    seed.set([rand(), rand(), rand(), rand()], i * 4)
    const h = (i / joins) * Math.PI * 2
    const size = 0.62 * (0.97 + rand() * 0.06)
    const x = 16 * Math.sin(h) ** 3
    const y = 13 * Math.cos(h) - 5 * Math.cos(2 * h) - 2 * Math.cos(3 * h) - Math.cos(4 * h)
    heart.set([(x / 17) * size, (y / 17) * size, i < joins ? 1 : 0], i * 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aS', new THREE.BufferAttribute(seed, 4))
  g.setAttribute('aHeart', new THREE.BufferAttribute(heart, 3))
  const mat = new THREE.ShaderMaterial({ vertexShader: FLY_VS, fragmentShader: FLY_FS, uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const points = new THREE.Points(g, mat)
  points.frustumCulled = false
  points.renderOrder = 5
  points.layers.set(1)
  points.raycast = () => {}
  return { points, dispose: () => [g, mat].forEach((d) => d.dispose()) }
}

// The flowers are the same on every tier; only the grass between them thins out.
const BLADES = { high: 30000, balanced: 24000, low: 16000 }

export default function Garden({ quality }) {
  const [day, dark] = useLoader(THREE.TextureLoader, [url('flowers.webp'), url('night-flowers.webp')])
  const gl = useThree((s) => s.gl)
  const dpr = useThree((s) => s.viewport.dpr)
  const roseBloomAt = useApp((s) => s.roseBloomAt)
  const mountedAt = useRef(performance.now())
  const floatRef = useRef()
  const lightRef = useRef()
  const haloRef = useRef()
  const hovered = useRef(false)
  const clock = useRef({ t: START, fade: 0, lit: false, pulse: 0, heart: 99, answered: 0 })
  const eye = useMemo(() => new THREE.Vector3(), [])
  const shared = useMemo(
    () => ({
      uTime: { value: 0 },
      uGrow: { value: 0 },
      uFade: { value: 0 },
      uLit: { value: 0 },
      uPulse: { value: 0 },
      uRipple: { value: 99 },
      uHeart: { value: 99 },
      uPx: { value: 1 },
      uGlow: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
    }),
    [],
  )

  useMemo(() => {
    for (const t of [day, dark]) {
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
      t.needsUpdate = true
      gl.initTexture(t) // sent to the graphics card now, not in the middle of the first frame
    }
  }, [day, dark, gl])

  const island = useMemo(() => islandGeometry(), [])
  const flowers = useMemo(() => makeFlowers(day, dark, shared), [day, dark, shared])
  const grass = useMemo(() => makeGrass(BLADES[quality] ?? BLADES.balanced, shared), [quality, shared])
  const flies = useMemo(() => makeFireflies(shared), [shared])
  const glowTex = useMemo(() => glowTexture(), [])
  useEffect(() => () => island.dispose(), [island])
  useEffect(() => () => flowers.dispose(), [flowers])
  useEffect(() => () => grass.dispose(), [grass])
  useEffect(() => () => flies.dispose(), [flies])
  useEffect(() => () => glowTex.dispose(), [glowTex])

  useFrame((state, dt) => {
    const g = clock.current
    const I = live.intensity
    const experience = useApp.getState().phase === 'experience'
    g.fade = experience ? Math.min(1, g.fade + dt * 2) : Math.max(0, g.fade - dt * 2)
    if (experience) g.t += Math.min(dt, 0.1)
    else if (g.fade === 0) {
      g.t = START
      g.lit = false
    }
    const f = floatRef.current
    f.visible = g.fade > 0
    if (!f.visible) return
    const e = state.clock.elapsedTime
    const age = roseBloomAt > mountedAt.current ? (performance.now() - roseBloomAt) / 1000 : 99
    const kick = Math.exp(-age * 2.4) * Math.sin(age * 9) * 0.03
    const bass = levels.bass * I
    f.position.y = BASE_Y + Math.sin(e * 0.62) * 0.06 * I
    f.rotation.set(Math.sin(e * 0.31) * 0.014 * I, e * 0.02 * I, Math.sin(e * 0.43) * 0.016 * I)
    // narrow screens: the whole island stays in view
    const half = Math.tan(THREE.MathUtils.degToRad(state.camera.fov / 2)) * state.camera.aspect * layoutFor(state.camera.aspect).radius
    const fit = Math.min(1, (half * 0.94) / (R * 1.08))
    const rise = 1 - (1 - Math.min(1, g.t / 1.8)) ** 3
    f.scale.setScalar(Math.max(0.001, fit * rise * g.fade * (1 + kick)))
    f.updateWorldMatrix(true, false)

    // once the note of a tap has faded, the fireflies answer with a heart in its place
    g.heart += dt
    if (age < 99 && g.answered !== roseBloomAt && age > 0.5 && useApp.getState().messageAt === 0 && g.heart > HEART_TIME) {
      g.answered = roseBloomAt
      g.heart = 0
    }

    const lit = THREE.MathUtils.smoothstep(g.t, 5.4, 9.5)
    g.pulse = THREE.MathUtils.damp(g.pulse, bass * 0.35 + (hovered.current ? 0.12 : 0), 4, dt)
    const cam = state.camera
    shared.uTime.value = e
    shared.uGrow.value = g.t
    shared.uFade.value = g.fade
    shared.uLit.value = lit
    shared.uPulse.value = g.pulse
    shared.uRipple.value = age
    shared.uHeart.value = g.heart
    shared.uPx.value = dpr
    shared.uGlow.value.copy(live.glow).multiplyScalar(0.9 + g.pulse)
    shared.uMoonDir.value.copy(live.moonPos).normalize()
    shared.uRight.value.setFromMatrixColumn(cam.matrixWorld, 0)
    shared.uUp.value.setFromMatrixColumn(cam.matrixWorld, 1)
    flowers.sort(f.worldToLocal(eye.copy(cam.position)))

    if (!g.lit && g.t > 6.6) {
      g.lit = true
      useApp.setState({ burst: { at: performance.now(), from: 'rose' } })
    }
    lightRef.current.color.copy(live.glow)
    lightRef.current.intensity = (3 + g.pulse * 6 + Math.max(0, kick) * 30) * lit * g.fade
    haloRef.current.material.color.copy(live.glow)
    haloRef.current.material.opacity = (0.13 + g.pulse * 0.2 + Math.max(0, kick) * 1.5) * lit * g.fade
  })

  const onClick = (ev) => {
    if (ev.delta > 8) return
    ev.stopPropagation()
    const s = useApp.getState()
    s.bloomRose()
    const msg = s.settings.message
    if (!msg.onRose) return
    if (msg.roseNotes !== false) s.showMessage(nextNote())
    else if (msg.text.trim()) s.showMessage()
  }

  return (
    <group ref={floatRef} visible={false}>
      <sprite ref={haloRef} position={[0, 0.9, 0]} scale={[7.5, 5, 1]} renderOrder={-1}>
        <spriteMaterial map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
      </sprite>
      <pointLight ref={lightRef} position={[0, 1.6, 0]} distance={6} decay={1.4} intensity={0} />
      <mesh geometry={island}>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0} />
      </mesh>
      <primitive object={grass.mesh} />
      <primitive object={flowers.solid} />
      <primitive object={flowers.edges} />
      <primitive object={flies.points} />
      <Butterflies heads={flowers.heads} clock={clock} />
      {/* generous invisible hit-area so it is easy to tap */}
      <mesh
        position={[0, 0.55, 0]}
        scale={[2.5, 1.2, 2.5]}
        onClick={onClick}
        onPointerOver={(ev) => {
          ev.stopPropagation()
          hovered.current = true
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          hovered.current = false
          document.body.style.cursor = ''
        }}
      >
        <sphereGeometry args={[1, 20, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  )
}
