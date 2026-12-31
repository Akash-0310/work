// "I miss you", a universe of words: a sun, and orbits written in ten languages.
// After i-miss-you-universe by Arpita Tech AI (@arpita_techai),
// https://github.com/Argupta99/creative-code-reels/tree/main/i-miss-you-universe
// The words fly in from far away and settle into rings around the sun.
// It keeps the rose's manners: tap for a note, music makes it glow.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { levels } from '../../audio/engine'
import { nextNote } from '../../lib/notes'
import { useApp } from '../../store/useApp'
import { rng } from '../garden/layout'
import { noiseUniform } from '../glsl'
import { layoutFor, live } from '../live'
import { CORONA_FS, DUST_FS, DUST_VS, SUN_FS, SUN_VS, WORD_FS, WORD_VS } from './shaders'

// Change or add phrases here; the rings fill themselves.
const PHRASES = ['I miss you', 'मुझे तुम्हारी याद आती है', 'তোমাকে মনে পড়ে', 'Te extraño', 'Tu me manques', 'Mi manchi', '보고 싶어', '会いたい', 'Ich vermisse dich', 'Seni özledim']
// radius, lines of text side by side, how far the ring leans (radians)
const RINGS = [[1.12, 2, 0.05], [1.84, 3, -0.04], [2.66, 3, 0.03], [3.56, 3, -0.025]]
const LINE = 0.185 // distance between lines
const HEIGHT = 0.25 // height of a card; the letters fill about half of it
const SUN_R = 0.5
const CENTRE_Y = 0.3
const TILT = 0.36 // the system leans toward the viewer, so the rings open up
const CELL = 128 // pixels per line in the atlas, eight times as wide
const FONT = '600 74px "Cormorant Garamond", "Noto Serif", "Noto Serif Devanagari", "Noto Serif Bengali", serif'
// ?roset=12 starts the clock at 12 s, as for the other centrepieces
const START = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('roset')) || 0

/** Every phrase on its own line of one texture, and how wide each came out (in line heights). */
function makeWords() {
  const canvas = document.createElement('canvas')
  canvas.width = CELL * 8
  canvas.height = CELL * PHRASES.length
  const g = canvas.getContext('2d')
  g.font = FONT
  g.fillStyle = '#fff'
  g.textBaseline = 'middle'
  const widths = PHRASES.map((text, i) => {
    const max = canvas.width - 32
    const w = Math.min(g.measureText(text).width, max)
    g.fillText(text, 16, CELL * (i + 0.54), max)
    return (w + 32) / CELL
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.NoColorSpace
  map.anisotropy = 8
  return { map, widths }
}

/** Fill every line of every ring with phrases, end to end, with even gaps. */
function placeWords(widths) {
  const rand = rng(909)
  const orbit = []
  const from = []
  const word = []
  const dir = new THREE.Vector3()
  RINGS.forEach(([radius, lines, lean], ring) => {
    for (let l = 0; l < lines; l++) {
      const r = radius + (l - (lines - 1) / 2) * LINE
      const around = Math.PI * 2 * r
      const picked = []
      let used = 0
      for (;;) {
        let i = Math.floor(rand() * PHRASES.length)
        if (i === picked[picked.length - 1]) i = (i + 1) % PHRASES.length
        if (used + widths[i] * HEIGHT > around) break
        picked.push(i)
        used += widths[i] * HEIGHT
      }
      const gap = (around - used) / picked.length
      let at = rand() * around
      for (const i of picked) {
        const w = widths[i] * HEIGHT
        dir.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(12 + rand() * 6)
        orbit.push(r, (at + w / 2) / r, 0, 0.16 / radius ** 0.8) // inner rings turn faster
        from.push(dir.x, dir.y, dir.z, rand())
        word.push(i, widths[i], 0.3 + ring * 0.55 + rand() * 1.3, lean)
        at += w + gap
      }
    }
  })
  return { orbit, from, word, count: orbit.length / 4 }
}

function build(shared) {
  const { map, widths } = makeWords()
  const { orbit, from, word, count } = placeWords(widths)
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }

  const cards = new THREE.InstancedBufferGeometry()
  cards.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3))
  cards.setIndex([0, 1, 2, 0, 2, 3])
  cards.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(new Float32Array(orbit), 4))
  cards.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 4))
  cards.setAttribute('aWord', new THREE.InstancedBufferAttribute(new Float32Array(word), 4))
  cards.instanceCount = count
  const wordMat = new THREE.ShaderMaterial({
    vertexShader: WORD_VS,
    fragmentShader: WORD_FS,
    uniforms: { ...shared, uWords: { value: map }, uHeight: { value: HEIGHT }, uRows: { value: PHRASES.length } },
    side: THREE.DoubleSide,
    ...additive,
  })
  const words = new THREE.Mesh(cards, wordMat)
  words.renderOrder = 4

  // fine dust along the orbits
  const rand = rng(31)
  const N = 1100
  const path = new Float32Array(N * 4)
  const seed = new Float32Array(N * 2)
  for (let i = 0; i < N; i++) {
    const [radius, lines, lean] = RINGS[Math.min(RINGS.length - 1, Math.floor(rand() ** 0.7 * RINGS.length))]
    const spread = (rand() + rand() - 1) * (lines * LINE * 0.5 + 0.22)
    path.set([radius + spread, rand() * Math.PI * 2, (rand() + rand() - 1) * 0.07, 0.16 / radius ** 0.8], i * 4)
    seed.set([rand(), lean], i * 2)
  }
  const specks = new THREE.BufferGeometry()
  specks.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
  specks.setAttribute('aOrbit', new THREE.BufferAttribute(path, 4))
  specks.setAttribute('aS', new THREE.BufferAttribute(seed, 2))
  const dustMat = new THREE.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, uniforms: shared, ...additive })
  const dust = new THREE.Points(specks, dustMat)
  dust.renderOrder = 3
  dust.layers.set(1) // too fine for the lake's mirror

  for (const o of [words, dust]) {
    o.frustumCulled = false
    o.raycast = () => {}
  }
  return { words, dust, dispose: () => [map, cards, wordMat, specks, dustMat].forEach((d) => d.dispose()) }
}

/** The words are drawn into a texture once, so wait for the typeface first. */
export default function Universe() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    const go = () => alive && setReady(true)
    document.fonts.load(FONT, 'I miss you').then(go, go)
    return () => {
      alive = false
    }
  }, [])
  return ready ? <Live /> : null
}

function Live() {
  const dpr = useThree((s) => s.viewport.dpr)
  const roseBloomAt = useApp((s) => s.roseBloomAt)
  const mountedAt = useRef(performance.now())
  const floatRef = useRef()
  const coronaRef = useRef()
  const hovered = useRef(false)
  const clock = useRef({ t: START, fade: 0, pulse: 0, lit: false })
  const shared = useMemo(
    () => ({
      uNoise: noiseUniform,
      uTime: { value: 0 },
      uClock: { value: 0 },
      uFade: { value: 0 },
      uPulse: { value: 0 },
      uTap: { value: 99 },
      uPx: { value: 1 },
    }),
    [],
  )
  const parts = useMemo(() => build(shared), [shared])
  useEffect(() => () => parts.dispose(), [parts])

  useFrame((state, dt) => {
    const g = clock.current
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
    const I = live.intensity
    const age = roseBloomAt > mountedAt.current ? (performance.now() - roseBloomAt) / 1000 : 99
    const beat = levels.bass * I * 0.4 + (hovered.current ? 0.15 : 0) + Math.exp(-age * 1.6) * 0.9
    g.pulse = THREE.MathUtils.damp(g.pulse, beat, 5, dt)
    const cam = state.camera
    // narrow screens: smaller, but the words stay large enough to read
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect * layoutFor(cam.aspect).radius
    f.scale.setScalar(THREE.MathUtils.clamp((half * 0.95) / 3.85, 0.68, 0.86))
    f.position.y = CENTRE_Y + Math.sin(e * 0.5) * 0.05 * I
    f.rotation.set(TILT + Math.sin(e * 0.23) * 0.03 * I, 0, Math.sin(e * 0.17) * 0.04 * I)
    shared.uTime.value = e
    shared.uClock.value = g.t
    shared.uFade.value = g.fade
    shared.uPulse.value = g.pulse
    shared.uTap.value = age
    shared.uPx.value = dpr
    // the glow faces the eye, whichever way the system is turned
    f.updateWorldMatrix(true, false)
    f.getWorldQuaternion(coronaRef.current.quaternion).invert().multiply(cam.quaternion)
    if (!g.lit && g.t > 4.4) {
      g.lit = true // the rings are complete
      useApp.setState({ burst: { at: performance.now(), from: 'rose' } })
    }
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
      <mesh>
        <sphereGeometry args={[SUN_R, 64, 48]} />
        <shaderMaterial vertexShader={SUN_VS} fragmentShader={SUN_FS} uniforms={shared} toneMapped={false} />
      </mesh>
      <mesh ref={coronaRef} renderOrder={1}>
        <planeGeometry args={[5, 5]} />
        <shaderMaterial
          vertexShader={'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'}
          fragmentShader={CORONA_FS}
          uniforms={shared}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <primitive object={parts.dust} />
      <primitive object={parts.words} />
      {/* generous invisible hit-area so it is easy to tap */}
      <mesh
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
        <sphereGeometry args={[1.3, 16, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  )
}
