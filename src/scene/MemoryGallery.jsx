import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { photoThumbUrl } from '../lib/sitePhotos'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { NOISE, noiseUniform } from './glsl'
import { live } from './live'

/* ---------- texture cache (thumbnails only, disposed when photos are deleted) ---------- */
const texCache = new Map()
const loader = new THREE.TextureLoader()

function getTexture(photo) {
  let entry = texCache.get(photo.id)
  if (!entry) {
    entry = { ready: false, tex: null }
    const url = photoThumbUrl(photo)
    entry.tex = loader.load(url, () => (entry.ready = true))
    entry.tex.colorSpace = THREE.SRGBColorSpace
    entry.tex.anisotropy = 4
    texCache.set(photo.id, entry)
  }
  return entry
}

function pruneTextures(liveIds) {
  for (const [id, entry] of texCache) {
    if (!liveIds.has(id)) {
      entry.tex.dispose()
      texCache.delete(id)
    }
  }
}

/* ---------- glowing "memory card" material ---------- */
const cardVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const cardFrag = /* glsl */ `
uniform sampler2D uMap; uniform float uReady, uReveal, uHover, uSeed, uAspect, uTime;
uniform vec2 uSize; uniform vec3 uGlow;
varying vec2 vUv;
${NOISE}
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 P = (vUv - 0.5) * uSize;
  vec2 halfP = vec2(uAspect * 0.5, 0.5);
  float dPhoto = sdRound(P, halfP, 0.03);
  float dFrame = sdRound(P, halfP + 0.04, 0.06);
  vec2 puv = P / (halfP * 2.0) + 0.5;
  vec3 img = uReady > 0.5 ? texture2D(uMap, puv).rgb * 1.3 : vec3(0.25, 0.22, 0.35);
  float inPhoto = 1.0 - smoothstep(-0.004, 0.004, dPhoto);
  float inFrame = 1.0 - smoothstep(-0.004, 0.004, dFrame);
  vec3 frame = mix(vec3(0.96, 0.94, 1.0), uGlow, 0.3) * (0.85 + 0.15 * sin(uTime * 1.5 + uSeed * 6.0));

  // dissolve from moonlight: noise threshold sweeps across the card
  float n = fbm(P * 3.2 + uSeed * 17.0);
  float th = uReveal * 1.3 - 0.15;
  float vis = 1.0 - smoothstep(th - 0.05, th, n);
  float edge = smoothstep(th - 0.16, th - 0.05, n) * vis;

  vec3 col = mix(frame, img, inPhoto);
  col = mix(col, vec3(1.0), (1.0 - smoothstep(0.6, 1.0, uReveal)) * 0.5);
  col *= 1.0 + uHover * 0.12;
  col += uGlow * edge * 2.5;
  float a = inFrame * vis;

  // soft glow that fades to nothing before the edge of the quad (no visible rectangle)
  float edgeFade = smoothstep(0.0, 0.1, -sdRound(P, uSize * 0.5, 0.0));
  float halo = exp(-max(dFrame, 0.0) * 22.0) * (1.0 - inFrame) * (0.3 + uHover * 0.55) * smoothstep(0.3, 1.0, uReveal) * edgeFade;
  float outA = a + halo * (1.0 - a);
  vec3 outC = (col * a + uGlow * 1.4 * halo * (1.0 - a)) / max(outA, 1e-3);
  if (outA < 0.003) discard;
  gl_FragColor = vec4(outC, outA);
}`

const CARD_H = 1.05
const PAD = 0.32

function MemoryCard({ photo, index, getPose, onPick }) {
  const ref = useRef()
  const hover = useRef(0)
  const hovered = useRef(false)
  const aspect = THREE.MathUtils.clamp((photo.width || 4) / (photo.height || 3), 0.5, 2)
  const size = useMemo(() => new THREE.Vector2(aspect + PAD, 1 + PAD), [aspect])
  const entry = getTexture(photo)
  const uniforms = useMemo(
    () => ({
      uNoise: noiseUniform,
      uMap: { value: entry.tex },
      uReady: { value: 0 },
      uReveal: { value: 0 },
      uHover: { value: 0 },
      uSeed: { value: Math.random() },
      uAspect: { value: aspect },
      uTime: { value: 0 },
      uSize: { value: size },
      uGlow: { value: live.glow },
    }),
    [entry, aspect, size],
  )
  const camera = useThree((s) => s.camera)
  const pose = useMemo(() => ({ pos: new THREE.Vector3(), scale: 1, reveal: 0, visible: true }), [])

  useFrame((state, dt) => {
    const m = ref.current
    getPose(index, pose, state.clock.elapsedTime, dt)
    m.visible = pose.visible
    if (!pose.visible) return
    m.position.copy(pose.pos)
    m.lookAt(camera.position)
    hover.current = THREE.MathUtils.damp(hover.current, hovered.current ? 1 : 0, 8, dt)
    m.scale.setScalar(CARD_H * pose.scale * (1 + hover.current * 0.12))
    uniforms.uReady.value = entry.ready ? 1 : 0
    uniforms.uReveal.value = pose.reveal
    uniforms.uHover.value = hover.current
    uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh
      ref={ref}
      renderOrder={8}
      onClick={(e) => {
        if (e.delta > 8 || pose.reveal < 0.6) return
        e.stopPropagation()
        onPick(photo)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        hovered.current = true
        document.body.style.cursor = 'zoom-in'
      }}
      onPointerOut={() => {
        hovered.current = false
        document.body.style.cursor = ''
      }}
    >
      <planeGeometry args={[size.x, size.y]} />
      <shaderMaterial vertexShader={cardVert} fragmentShader={cardFrag} uniforms={uniforms} transparent depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const bezier = (out, a, c, b, t) => {
  const u = 1 - t
  out.set(
    u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    u * u * a.z + 2 * u * t * c.z + t * t * b.z,
  )
  return out
}

/* ---------- Mode 1: memories orbiting the rose ---------- */
function OrbitRing({ photos, closing, onPick }) {
  const aspect = useThree((s) => s.size.width / s.size.height)
  const shown = useMemo(() => photos.slice(0, 18), [photos])
  const progress = useRef(shown.map(() => 0))
  const rot = useRef(0)
  const start = useRef(performance.now())
  const tmp = useMemo(() => ({ slot: new THREE.Vector3(), ctrl: new THREE.Vector3() }), [])

  useEffect(() => {
    progress.current = shown.map((_, i) => progress.current[i] || 0)
  }, [shown])

  const n = shown.length
  const portrait = aspect < 0.85
  const radius = portrait ? THREE.MathUtils.clamp(1.2 + aspect * 1.6, 1.6, 2.35) : 3.5
  const getPose = (i, pose, t, dt) => {
    if (i === 0) rot.current += dt * 0.09 * live.intensity
    const since = (performance.now() - start.current) / 1000
    const delay = 0.2 + i * 0.13
    const dir = closing ? -1 : since > delay ? 1 : 0
    const speed = closing ? 1 / 1.2 : 1 / 2.4
    const p = THREE.MathUtils.clamp((progress.current[i] || 0) + dir * dt * speed, 0, 1)
    progress.current[i] = p
    const twoRings = n > 9
    const a = (i / n) * Math.PI * 2 + rot.current
    const r = radius * (twoRings && i % 2 ? 0.88 : 1)
    // phones: a tilted ring, so photos pass below the bloom in front and above it behind,
    // instead of covering the rose and each other on a narrow screen
    const ringY = portrait
      ? 0.55 - Math.cos(a) * 1.55 + (twoRings ? (i % 2 ? 0.45 : -0.2) : 0)
      : twoRings
        ? i % 2
          ? 1.0
          : -0.35
        : 0.35
    tmp.slot.set(Math.sin(a) * r, ringY + Math.sin(t * 0.6 + i * 1.3) * 0.12, Math.cos(a) * r * (portrait ? 0.8 : 1))
    tmp.ctrl.copy(live.moonPos).add(tmp.slot).multiplyScalar(0.5)
    tmp.ctrl.y += 6
    const e = easeInOut(p)
    bezier(pose.pos, live.moonPos, tmp.ctrl, tmp.slot, e)
    pose.scale = 0.25 + 0.75 * e
    pose.reveal = THREE.MathUtils.smoothstep(p, 0.5, 1)
    pose.visible = p > 0.001
  }

  return shown.map((photo, i) => <MemoryCard key={photo.id} photo={photo} index={i} getPose={getPose} onPick={onPick} />)
}

/* ---------- Mode 2: random memories drifting down from the moon ---------- */
const TRAVEL = 3
const LINGER = 7
const FADE = 1.8
const PHONE_SLOTS = [
  [-0.75, 2.35, -0.4],
  [0.8, 2.1, 0.1],
  [-1.05, -1.25, 0.6],
  [1.05, -1.0, 0.8],
]

function Moonfall({ photos, closing, onPick }) {
  const aspect = useThree((s) => s.size.width / s.size.height)
  const [drifters, setDrifters] = useState([])
  const recent = useRef([])
  const nextSpawn = useRef(0)
  const keyRef = useRef(0)
  const tmp = useMemo(() => ({ ctrl: new THREE.Vector3() }), [])

  useFrame((state) => {
    const now = state.clock.elapsedTime
    if (closing || !photos.length) return
    if (now > nextSpawn.current && drifters.length < 4) {
      let pool = photos.filter((p) => !recent.current.includes(p.id) && !drifters.some((d) => d.photo.id === p.id))
      if (!pool.length) pool = photos.filter((p) => !drifters.some((d) => d.photo.id === p.id))
      if (pool.length) {
        const photo = pool[Math.floor(Math.random() * pool.length)]
        recent.current = [...recent.current, photo.id].slice(-Math.min(6, Math.max(1, photos.length - 1)))
        const side = Math.random() < 0.5 ? -1 : 1
        let slot = -1
        let target
        if (aspect < 0.85) {
          // phones: four spots that never cover the flower or each other: two above the bloom, two beside the stem
          const free = PHONE_SLOTS.map((_, k) => k).filter((k) => !drifters.some((d) => d.slot === k))
          slot = free[Math.floor(Math.random() * free.length)] ?? 0
          const [x, y, z] = PHONE_SLOTS[slot]
          target = new THREE.Vector3(x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.2, z)
        } else {
          target = new THREE.Vector3(side * (1.25 + Math.random() * 3.4), -0.6 + Math.random() * 2.1, -1.2 + Math.random() * 2.6)
        }
        setDrifters((d) => [...d, { key: ++keyRef.current, photo, born: now, target, slot, seed: Math.random() * 10 }])
      }
      nextSpawn.current = now + 2.6 + Math.random() * 1.2
    }
    // retire finished drifters
    if (drifters.some((d) => now - d.born > TRAVEL + LINGER + FADE)) {
      setDrifters((ds) => ds.filter((d) => now - d.born <= TRAVEL + LINGER + FADE))
    }
  })

  const closeAt = useRef(null)
  return drifters.map((d) => {
    const getPose = (_, pose, t, dt) => {
      let age = t - d.born
      if (closing) {
        if (closeAt.current == null) closeAt.current = t
        age = Math.max(age, TRAVEL + LINGER + (t - closeAt.current))
      }
      const travel = THREE.MathUtils.clamp(age / TRAVEL, 0, 1)
      const e = easeInOut(travel)
      tmp.ctrl.copy(live.moonPos).add(d.target).multiplyScalar(0.5)
      tmp.ctrl.y += 5
      bezier(pose.pos, live.moonPos, tmp.ctrl, d.target, e)
      pose.pos.y += Math.sin(t * 0.8 + d.seed) * 0.1 * e
      pose.pos.x += Math.sin(t * 0.5 + d.seed * 2) * 0.06 * e
      const fadeOut = THREE.MathUtils.clamp((age - TRAVEL - LINGER) / FADE, 0, 1)
      pose.scale = (0.2 + 0.8 * e) * (1 + fadeOut * 0.15)
      pose.reveal = THREE.MathUtils.smoothstep(travel, 0.45, 1) * (1 - fadeOut)
      pose.visible = pose.reveal > 0.001 || travel < 1
    }
    return <MemoryCard key={d.key} photo={d.photo} index={0} getPose={getPose} onPick={onPick} />
  })
}

/* ---------- root: keeps cards alive while they fly back into the moon ---------- */
export default function MemoryGallery() {
  const gallery = useApp((s) => s.gallery)
  const photos = useLibrary((s) => s.photos)
  const [present, setPresent] = useState(false)
  const [session, setSession] = useState(0)

  useEffect(() => {
    pruneTextures(new Set(photos.map((p) => p.id)))
  }, [photos])

  useEffect(() => {
    if (gallery.open) {
      setPresent(true)
      setSession((s) => s + 1)
      return
    }
    const t = setTimeout(() => setPresent(false), 2600)
    return () => clearTimeout(t)
  }, [gallery.open, gallery.mode])

  if (!present || !photos.length) return null
  const closing = !gallery.open
  const onPick = (photo) => {
    const idx = useLibrary.getState().photos.findIndex((p) => p.id === photo.id)
    if (idx >= 0) useApp.getState().setLightbox(idx)
  }
  if (gallery.mode === 'orbit') return <OrbitRing key={`o${session}`} photos={photos} closing={closing} onPick={onPick} />
  if (gallery.mode === 'moonfall') return <Moonfall key={`m${session}`} photos={photos} closing={closing} onPick={onPick} />
  return null
}
