import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../../audio/engine'
import { ROSE_COLORS } from '../../lib/palettes'
import { useApp } from '../../store/useApp'
import { nextNote } from '../../lib/notes'
import { live } from '../live'
import { leafGeometry, petalGeometry, rosePetalSpecs, sepalSpecs, taperedTube } from './roseGeometry'
import { glowTexture, leafTexture, petalBumpTexture, petalTexture, stemTexture } from './textures'

const HEAD_Y = 0.2
const HEAD_SCALE = 1
const WARM_RED = new THREE.Color('#ff3355')

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x) => x * x * (3 - 2 * x)
// gentle overshoot so each petal "pops" open like it is unfurling
const easeOutBack = (x) => {
  const c = 1.35
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
}

function seeded(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

/** Place a few glossy dew drops on the inner face of a petal (local space). */
function dewPositions(geo, count, rand, bloom = 0.9) {
  const pos = geo.getAttribute('position')
  const morph = geo.morphAttributes.position[0]
  const nor = geo.getAttribute('normal')
  const out = []
  const nu = 18
  const nv = 24
  for (let k = 0; k < count; k++) {
    const i = Math.round(nu * (0.3 + rand() * 0.4))
    const j = Math.round(nv * (0.28 + rand() * 0.25))
    const idx = j * (nu + 1) + i
    const p = new THREE.Vector3().fromBufferAttribute(pos, idx)
    const m = new THREE.Vector3().fromBufferAttribute(morph, idx)
    p.lerp(m, bloom)
    const n = new THREE.Vector3().fromBufferAttribute(nor, idx)
    if (n.z > 0) n.negate() // inner face points toward the flower axis (−Z)
    p.addScaledVector(n, 0.012)
    out.push({ p, n, s: 0.6 + rand() * 0.8 })
  }
  return out
}

function buildRose() {
  const disposables = []
  const track = (x) => (disposables.push(x), x)
  const rand = seeded(11)

  const petalMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.5,
      sheen: 1,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color('#ff9fb4'),
      clearcoat: 0.08,
      clearcoatRoughness: 0.6,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.07,
      envMapIntensity: 0.7,
    }),
  )
  const bump = track(petalBumpTexture())
  petalMat.bumpMap = bump
  petalMat.bumpScale = 0.35

  const greenTex = track(leafTexture())
  const sepalMat = track(
    new THREE.MeshStandardMaterial({ color: '#ffffff', map: greenTex, vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }),
  )
  const stemTex = track(stemTexture())
  const stemMat = track(new THREE.MeshStandardMaterial({ map: stemTex, roughness: 0.55, color: '#9fbf8a' }))
  const leafMat = track(
    new THREE.MeshStandardMaterial({
      map: greenTex,
      side: THREE.DoubleSide,
      roughness: 0.7,
      emissive: new THREE.Color('#0d2a10'),
      emissiveIntensity: 0.35,
    }),
  )
  const thornMat = track(new THREE.MeshStandardMaterial({ color: '#5b3a22', roughness: 0.5 }))
  const dewMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.03,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.55,
      envMapIntensity: 3,
      emissive: new THREE.Color('#ffe3ec'),
      emissiveIntensity: 0.25,
    }),
  )
  const dewGeo = track(new THREE.SphereGeometry(0.02, 14, 10))
  dewGeo.scale(1, 0.55, 1)

  const root = new THREE.Group()
  const head = new THREE.Group()
  head.position.y = HEAD_Y
  root.add(head)

  const makeRing = (specs, mat, withDew) =>
    specs.map((spec, k) => {
      // subtle per-petal colour variation: some a touch deeper, some a touch warmer
      const v = 0.92 + rand() * 0.14
      const tint = [v, v * (0.96 + rand() * 0.06), v * (0.95 + rand() * 0.08)]
      const geo = track(petalGeometry(spec.closed, spec.open, spec.depth, 18, 24, tint))
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      const pivot = new THREE.Group()
      pivot.rotation.order = 'YXZ'
      pivot.rotation.y = spec.az
      pivot.position.set(Math.sin(spec.az) * spec.r, spec.y, Math.cos(spec.az) * spec.r)
      pivot.add(mesh)
      head.add(pivot)
      if (withDew && spec.t > 0.45 && rand() < 0.7) {
        for (const d of dewPositions(geo, 1 + Math.floor(rand() * 3), rand)) {
          const drop = new THREE.Mesh(dewGeo, dewMat)
          drop.position.copy(d.p)
          drop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.n.clone().negate())
          drop.scale.setScalar(d.s)
          mesh.add(drop)
        }
      }
      return { pivot, mesh, spec, phase: rand() * Math.PI * 2, index: k }
    })

  const petals = makeRing(rosePetalSpecs(32), petalMat, true)
  const sepals = makeRing(sepalSpecs(5), sepalMat, false)

  // receptacle (rose hip) where petals meet the stem
  const hip = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 24, 16)), stemMat)
  hip.scale.set(1, 1.2, 1)
  hip.position.y = -0.1
  head.add(hip)

  // stem: gentle S curve, tapering toward the bloom
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, HEAD_Y - 0.15, 0),
    new THREE.Vector3(0.05, -0.7, 0.03),
    new THREE.Vector3(-0.07, -1.5, -0.04),
    new THREE.Vector3(0.06, -2.3, 0.03),
    new THREE.Vector3(0.0, -3.05, 0.0),
  ])
  const stem = new THREE.Mesh(track(taperedTube(curve, 90, 12, 0.042, 0.058)), stemMat)
  stem.castShadow = true
  root.add(stem)

  // thorns
  const thornGeo = track(new THREE.ConeGeometry(0.026, 0.12, 8))
  thornGeo.translate(0, 0.05, 0)
  const frames = curve.computeFrenetFrames(40, false)
  const P = new THREE.Vector3()
  ;[0.18, 0.31, 0.47, 0.58, 0.72, 0.86].forEach((s, k) => {
    curve.getPointAt(s, P)
    const fi = Math.round(s * 40)
    const ang = k * 2.3
    const out = new THREE.Vector3()
      .addScaledVector(frames.normals[fi], Math.cos(ang))
      .addScaledVector(frames.binormals[fi], Math.sin(ang))
      .normalize()
    const dir = out.clone().addScaledVector(frames.tangents[fi], 0.55).normalize()
    const th = new THREE.Mesh(thornGeo, thornMat)
    th.position.copy(P).addScaledVector(out, 0.04)
    th.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    root.add(th)
  })

  // leaves: two compound leaves, each with a petiole and three leaflets
  const leaves = []
  const clusters = []
  const addLeafCluster = (s, az, scale) => {
    curve.getPointAt(s, P)
    const cluster = new THREE.Group()
    cluster.position.copy(P)
    cluster.rotation.y = az
    root.add(cluster)
    clusters.push(cluster)
    const tilt = new THREE.Group()
    tilt.rotation.z = -1.05
    cluster.add(tilt)
    const pet = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, 0.3 * scale, 0.02),
      new THREE.Vector3(0, 0.62 * scale, -0.04),
    ])
    tilt.add(new THREE.Mesh(track(taperedTube(pet, 16, 6, 0.016, 0.011)), stemMat))
    const roll = new THREE.Group()
    roll.rotation.y = 1.35
    tilt.add(roll)
    const mk = (L, W, pos, rz, rx, seed) => {
      const g = track(leafGeometry({ L: L * scale, W: W * scale, fold: 0.32, bend: 0.7, seed }))
      const m = new THREE.Mesh(g, leafMat)
      m.castShadow = true
      m.position.copy(pos)
      m.rotation.set(rx, 0, rz)
      roll.add(m)
      leaves.push({ mesh: m, base: m.rotation.clone(), seed })
    }
    mk(0.78, 0.48, new THREE.Vector3(0, 0.6 * scale, -0.04), 0, -0.25, 1)
    mk(0.55, 0.34, new THREE.Vector3(0, 0.36 * scale, 0), 0.95, -0.35, 2)
    mk(0.55, 0.34, new THREE.Vector3(0, 0.36 * scale, 0), -0.95, -0.35, 3)
  }
  addLeafCluster(0.36, 0.3, 1)
  addLeafCluster(0.6, Math.PI + 0.6, 0.85)

  return { root, head, petals, sepals, leaves, clusters, petalMat, disposables }
}

const SPROUT_UP = 0.5 // the plant rises out of the ground in ≈ 2 s once a mood is chosen
const GROW_UP = 0.32 // then the bloom opens in ≈ 3 s
const GROW_DOWN = 1.5 // folding back into a bud before a colour change
const STEM_BASE = -3.05 // where the stem meets the ground (rose-local); the plant grows from here
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3)

export default function Rose({ quality }) {
  const roseColor = useApp((s) => s.settings.roseColor)
  const bloomOpen = useApp((s) => s.bloomOpen)
  const roseBloomAt = useApp((s) => s.roseBloomAt)
  const bloomRose = useApp((s) => s.bloomRose)

  const rose = useMemo(() => buildRose(), [])
  const floatRef = useRef()
  const lightRef = useRef()
  const haloRef = useRef()
  const hovered = useRef(false)
  const glowTex = useMemo(() => glowTexture(), [])
  // growth state machine:
  //   sprout ∈ [0,1]: the whole plant rising from the ground (once, after the mood is chosen)
  //   v ∈ [0,1]: the bloom, 0 = nothing, ~0.2 = closed bud, 1 = full rose (also folds for colour changes)
  const grow = useRef({ sprout: 0, v: 0, pending: null, applied: null, texture: null, bloomed: false })

  useEffect(
    () => () => {
      rose.disposables.forEach((d) => d.dispose())
      grow.current.texture?.dispose()
    },
    [rose],
  )
  useEffect(() => () => glowTex.dispose(), [glowTex])

  // shadows follow the quality tier without rebuilding geometry
  useEffect(() => {
    const on = quality !== 'low'
    rose.root.traverse((o) => {
      if (o.isMesh) o.castShadow = on
    })
  }, [quality, rose])

  const applyColor = (id) => {
    const pal = ROSE_COLORS[id] || ROSE_COLORS.crimson
    const tex = petalTexture(pal)
    const m = rose.petalMat
    const old = grow.current.texture
    m.map = tex
    m.emissiveMap = tex
    m.sheenColor.set(pal.sheen)
    if (!old) m.needsUpdate = true // first assignment adds the map to the shader
    old?.dispose()
    grow.current.texture = tex
    grow.current.applied = id
  }

  // colour change → fold back into a bud, repaint, then grow again
  useEffect(() => {
    const g = grow.current
    if (!g.applied) applyColor(roseColor)
    else if (g.applied !== roseColor) g.pending = roseColor
  }, [roseColor]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    const I = live.intensity
    const g = grow.current
    const phase = useApp.getState().phase

    // --- growth ---
    // hidden on the intro and mood screens; sprouts once the experience begins
    const live3d = phase === 'experience'
    g.sprout = live3d ? Math.min(1, g.sprout + dt * SPROUT_UP) : Math.max(0, g.sprout - dt * 2)
    const sprout = easeOutCubic(g.sprout)
    rose.root.visible = g.sprout > 0.001
    const sc = Math.max(0.001, sprout)
    rose.root.scale.setScalar(sc)
    rose.root.position.y = STEM_BASE * (1 - sc) // keep the base planted while it grows
    // a little sway while it is shooting up
    rose.root.rotation.z = Math.sin(t * 3.1) * 0.06 * (1 - sprout)

    // the bud forms as the stem finishes rising, then the bloom opens
    let target = live3d && g.sprout > 0.55 ? 1 : 0
    if (g.pending) target = 0.1
    if (g.v < target) g.v = Math.min(target, g.v + dt * GROW_UP)
    else g.v = Math.max(target, g.v - dt * GROW_DOWN)
    if (g.pending && g.v <= 0.12) {
      applyColor(g.pending)
      g.pending = null
      useApp.setState({ burst: { at: performance.now(), from: 'rose' } })
    }
    const v = g.v
    if (!g.bloomed && v > 0.85) {
      g.bloomed = true
      useApp.setState({ burst: { at: performance.now(), from: 'rose' } })
    }

    // rests as a full rose; a tap lets it breathe open a little further
    const targetBloom = bloomOpen ? 1.1 : 0.9
    live.bloom = THREE.MathUtils.damp(live.bloom, targetBloom, 1.15, dt)
    const b = live.bloom
    const bassT = levels.bass * I

    // petals unfurl from the heart outward, each with its own delay
    for (const p of rose.petals) {
      const delay = p.spec.t * 0.55
      const local = clamp01((v - delay) / 0.42)
      const s = Math.max(0.001, local < 1 ? easeOutBack(local) : 1)
      p.pivot.scale.setScalar(s)
      const bud = p.spec.tiltClosed * 0.35
      const open = THREE.MathUtils.lerp(p.spec.tiltClosed, p.spec.tiltOpen, b)
      const flutter = Math.sin(t * 1.2 + p.phase) * 0.012 * I + levels.mid * 0.04 * p.spec.t * I
      p.pivot.rotation.x = THREE.MathUtils.lerp(bud, open, smooth(local)) + flutter * local
      p.mesh.morphTargetInfluences[0] = b * smooth(local)
    }
    const sepalGrow = smooth(clamp01((g.sprout - 0.45) / 0.45))
    for (const p of rose.sepals) {
      p.pivot.scale.setScalar(Math.max(0.001, sepalGrow))
      const open = THREE.MathUtils.lerp(p.spec.tiltClosed, p.spec.tiltOpen, b)
      // sepals hug the bud first, then fold down as the bloom opens
      p.pivot.rotation.x = THREE.MathUtils.lerp(0.35, open, smooth(clamp01((v - 0.15) / 0.5)))
      p.mesh.morphTargetInfluences[0] = b
    }
    const leafGrow = smooth(clamp01((g.sprout - 0.3) / 0.6))
    for (const c of rose.clusters) c.scale.setScalar(Math.max(0.001, leafGrow))
    for (const l of rose.leaves) {
      l.mesh.rotation.x = l.base.x + Math.sin(t * 0.9 + l.seed * 2) * 0.05 * I
      l.mesh.rotation.z = l.base.z + Math.sin(t * 0.7 + l.seed) * 0.03 * I
    }

    // petals glow softly while they are being born
    rose.petalMat.emissiveIntensity = 0.07 + (1 - v) * 0.3

    rose.root.rotation.y += dt * 0.075 * I
    const age = (performance.now() - roseBloomAt) / 1000
    const kick = roseBloomAt ? Math.exp(-age * 2.4) * Math.sin(age * 9) * 0.05 : 0
    rose.head.scale.setScalar(HEAD_SCALE * (0.75 + 0.25 * v) * (1 + kick + bassT * 0.03))

    const f = floatRef.current
    f.position.y = Math.sin(t * 0.62) * 0.07 * I
    f.rotation.z = Math.sin(t * 0.43) * 0.035 * I
    f.rotation.x = Math.sin(t * 0.31) * 0.022 * I

    const hoverBoost = hovered.current ? 1.2 : 0
    const lightTarget = (2 + bassT * 3 + hoverBoost + Math.max(0, kick) * 12 + (1 - v) * 2) * sprout
    lightRef.current.intensity = THREE.MathUtils.damp(lightRef.current.intensity, lightTarget, 2.5, dt)
    lightRef.current.color.copy(live.glow).lerp(WARM_RED, 0.5)
    haloRef.current.material.color.copy(live.glow)
    const haloTarget = (0.2 + bassT * 0.15 + hoverBoost * 0.06 + Math.max(0, kick) * 1.5 + (1 - v) * 0.15) * sprout
    haloRef.current.material.opacity = THREE.MathUtils.damp(haloRef.current.material.opacity, haloTarget, 3, dt)
  })

  const onClick = (e) => {
    if (e.delta > 8) return
    e.stopPropagation()
    bloomRose()
    const s = useApp.getState()
    const msg = s.settings.message
    if (!msg.onRose) return
    // a different little note on every tap, unless they chose to show their own message
    if (msg.roseNotes !== false) s.showMessage(nextNote())
    else if (msg.text.trim()) s.showMessage()
  }

  return (
    <group ref={floatRef}>
      <sprite ref={haloRef} position={[0, HEAD_Y + 0.25, -0.6]} scale={[5.2, 5.2, 1]}>
        <spriteMaterial map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.25} />
      </sprite>
      <pointLight ref={lightRef} position={[0, HEAD_Y - 1.3, 1.5]} distance={7} decay={1.6} intensity={2} />
      <primitive object={rose.root} />
      {/* generous invisible hit-area so the bloom is easy to tap */}
      <mesh
        position={[0, HEAD_Y + 0.15, 0]}
        onClick={onClick}
        onPointerOver={(e) => {
          e.stopPropagation()
          hovered.current = true
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          hovered.current = false
          document.body.style.cursor = ''
        }}
      >
        <sphereGeometry args={[1.25, 16, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  )
}
