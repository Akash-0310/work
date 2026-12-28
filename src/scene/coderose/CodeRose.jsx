// The code rose: a rose built out of the characters of its own source code,
// typed in, flown into place and lit, like FORM//FLUX's rose episode
// (https://github.com/Sxnjiq/formflux, MIT, see LICENSE-formflux.txt).
// Same tap / notes / colour behaviour as the classic rose.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../../audio/engine'
import { ROSE_COLORS } from '../../lib/palettes'
import { nextNote } from '../../lib/notes'
import { useApp } from '../../store/useApp'
import { live } from '../live'
import { glowTexture } from '../rose/textures'
import { CELL, DENSE, SPARSE, glyphAtlas, layers } from './atlas'
import { typedLine, layer } from './quotes'
import { PARTS, STEM_FROM, VERTICES, births, bloomAt, pose, smooth, tones } from './roseShape'
import { DEPTH_FS, DEPTH_VS, LETTER_FS, LETTER_VS, SHADOW_FS, SHADOW_VS, SHEET_FS, SHEET_VS } from './shaders'
import { typeset } from './typeset'

const SCALE = 1.3
const GROUND_Y = -3.45
const OFFSET = GROUND_Y - STEM_FROM * SCALE // stem planted in the ground
const HEAD_Y = OFFSET + 0.35 * SCALE // middle of the flower, in scene units
// the original looks down into the cup from ~27 degrees; our camera sits lower,
// so the rose leans towards the viewer a little, pivoting where it meets the ground
const TILT = 0.24
const TEX_W = 512
const TEX_H = Math.ceil(VERTICES / TEX_W)
const REST_TIME = 11 // pose used to typeset the characters
const FILL = 0.2 // tint of the sheet behind the characters
const DRIFT_CYCLE = 30 // the original drifts once; the live rose repeats every 30 s
// direction towards the key light, in the scene; gains: key, ambient, rim, through
// (leaned with the rose, so the light falls on it exactly as in the original)
const KEY = new THREE.Vector3(-0.5, 0.95, 0.7).normalize().applyAxisAngle(new THREE.Vector3(1, 0, 0), TILT)
const GAIN = new THREE.Vector4(1.05, 0.42, 0.55, 0.3)
const LIGHT_SPAN = 2.6
const LIGHT_TARGET = new THREE.Vector3(0, -0.3, 0)
const WARM_RED = new THREE.Color('#ff3355')
// ?roset=12 starts the rose's clock at 12 s (to look at a moment without waiting)
const START = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('roset')) || 0

// shade, deep, pale: the rose episode's palette, kept exact for crimson
const FORMFLUX_PETAL = [
  [0.3, 0.0, 0.09],
  [1.0, 0.02, 0.33],
  [1.0, 0.47, 0.75],
]
const LEAF = [
  [0.0, 0.1, 0.07],
  [0.02, 0.3, 0.17],
  [0.16, 0.56, 0.36],
]
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
function petalPalette(id) {
  if (!ROSE_COLORS[id] || id === 'crimson') return FORMFLUX_PETAL
  const p = ROSE_COLORS[id]
  return [rgb(p.base), rgb(p.body), rgb(p.sheen)]
}

function mulberry32(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Orthographic view from the key light, for the shadow map (Lights.matrix). */
function lightMatrix(key, target, out) {
  const d = key.clone().normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(d).normalize()
  const up = d.clone().cross(right)
  const s = 1 / LIGHT_SPAN
  const rows = [right.multiplyScalar(s), up.multiplyScalar(s), d.clone().multiplyScalar(-s / 2)]
  const tr = rows.map((r) => -r.dot(target))
  out.set(
    rows[0].x, rows[0].y, rows[0].z, tr[0],
    rows[1].x, rows[1].y, rows[1].z, tr[1],
    rows[2].x, rows[2].y, rows[2].z, tr[2],
    0, 0, 0, 1,
  )
  return out
}

/** Typeset the finished rose once, then schedule every character (Studio.typeset). */
function buildCodeRose() {
  const P = new Float32Array(TEX_W * TEX_H * 4)
  pose(P, REST_TIME)
  const vertexBirth = births()
  const text = typeset(P, vertexBirth, tones())
  const n = text.count
  const rng = mulberry32(7)
  const seed = new Float32Array(n)
  const a = new Float32Array(n * 4)
  const b = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) seed[i] = rng()
  for (let i = 0; i < n; i++) {
    const when = 8 + 6 * rng()
    const release = rng() < 0.035 ? when : -1
    a[i * 4] = text.scale[i]
    a[i * 4 + 2] = text.part[i]
    a[i * 4 + 3] = seed[i]
    b[i * 4] = text.birth[i] + 0.22 * seed[i]
    b[i * 4 + 1] = text.tone[i]
    b[i * 4 + 2] = release
  }
  // each row quotes the line of code active when it is typed
  const starts = text.rowStart
  for (let r = 0; r < starts.length; r++) {
    const from = starts[r]
    const to = r + 1 < starts.length ? starts[r + 1] : n
    const rowBirths = []
    for (let i = from; i < to; i++) rowBirths.push(b[i * 4])
    rowBirths.sort((x, y) => x - y)
    const moment = rowBirths[rowBirths.length >> 1]
    const [string, x] = typedLine(Math.max(moment, 0))
    for (let i = from; i < to; i++) {
      const pick = text.column[i] % string.length
      a[i * 4 + 1] = layer(string[pick])
      b[i * 4 + 3] = x[pick % x.length]
    }
  }

  // one quad per character
  const letters = new THREE.InstancedBufferGeometry()
  letters.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3))
  letters.setIndex([0, 1, 2, 2, 1, 3])
  letters.setAttribute('a_corner', new THREE.InstancedBufferAttribute(text.corner, 4))
  letters.setAttribute('a_weight', new THREE.InstancedBufferAttribute(text.weight, 4))
  letters.setAttribute('a_a', new THREE.InstancedBufferAttribute(a, 4))
  letters.setAttribute('a_b', new THREE.InstancedBufferAttribute(b, 4))
  letters.instanceCount = n

  // the posed sheets: a texture for the characters and a mesh for the dark sheets
  const posTex = new THREE.DataTexture(P, TEX_W, TEX_H, THREE.RGBAFormat, THREE.FloatType)
  posTex.minFilter = posTex.magFilter = THREE.NearestFilter
  posTex.needsUpdate = true
  const shared = new THREE.InterleavedBuffer(P, 4).setUsage(THREE.DynamicDrawUsage)
  const sheets = new THREE.BufferGeometry()
  sheets.setAttribute('position', new THREE.InterleavedBufferAttribute(shared, 3, 0))
  sheets.setAttribute('a_birth', new THREE.BufferAttribute(vertexBirth, 1))
  const vertexPart = new Float32Array(VERTICES)
  const index = []
  PARTS.forEach((part, k) => {
    vertexPart.fill(k, part.offset, part.offset + part.count)
    for (let s = 0; s < part.n; s++) {
      const base = part.offset + s * part.nu * part.nv
      for (let u = 0; u < part.nu - 1; u++)
        for (let v = 0; v < part.nv - 1; v++) {
          const i = base + u * part.nv + v
          const j = i + part.nv
          index.push(i, j, j + 1, i, j + 1, i + 1)
        }
    }
  })
  sheets.setAttribute('a_part', new THREE.BufferAttribute(vertexPart, 1))
  sheets.setIndex(index)

  const atlas = glyphAtlas()
  const shadow = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true })
  shadow.depthTexture = new THREE.DepthTexture(1024, 1024)
  shadow.depthTexture.type = THREE.UnsignedIntType

  // view depth of the sheets: hides characters behind them, shades the folds
  const depth = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true })
  depth.texture.minFilter = depth.texture.magFilter = THREE.NearestFilter
  depth.texture.generateMipmaps = false

  const palette = [...FORMFLUX_PETAL, ...LEAF].map((c) => new THREE.Vector3(...c))
  const letterMat = new THREE.ShaderMaterial({
    vertexShader: LETTER_VS,
    fragmentShader: LETTER_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
    uniforms: {
      u_pos: { value: posTex },
      u_posW: { value: TEX_W },
      u_atlas: { value: atlas },
      u_shadow: { value: shadow.depthTexture },
      u_lightVP: { value: new THREE.Matrix4() },
      u_shadowOn: { value: 1 },
      u_eye: { value: new THREE.Vector3() },
      u_key: { value: new THREE.Vector3() },
      u_gain: { value: GAIN },
      u_time: { value: 0 },
      u_cell: { value: CELL },
      u_life: { value: 1 },
      u_fade: { value: 0 },
      u_boost: { value: 1 },
      u_cycle: { value: DRIFT_CYCLE },
      u_palette: { value: palette },
      u_lift: { value: PARTS.map((p) => p.lift) },
      u_swap: { value: new THREE.Vector2(0.62, -1.0) },
      u_dense: { value: layers(DENSE) },
      u_sparse: { value: layers(SPARSE) },
      u_srcBase: { value: new THREE.Vector3() },
      u_srcRight: { value: new THREE.Vector3(1, 0, 0) },
      u_srcScale: { value: 0.002 },
      u_depth: { value: depth.texture },
      u_zRef: { value: 0 },
      u_scale: { value: SCALE },
      u_hollow: { value: 1 },
    },
  })
  const sheetMat = new THREE.ShaderMaterial({
    vertexShader: SHEET_VS,
    fragmentShader: SHEET_FS,
    side: THREE.DoubleSide,
    toneMapped: false,
    depthWrite: false, // characters are hidden by the depth pass, whole, never cut
    uniforms: {
      u_time: { value: 0 },
      u_shade: { value: [palette[0], palette[3]] },
      u_key: { value: new THREE.Vector3() },
      u_fill: { value: FILL },
      u_fade: { value: 0 },
    },
  })
  const shadowMat = new THREE.ShaderMaterial({
    vertexShader: SHADOW_VS,
    fragmentShader: SHADOW_FS,
    side: THREE.DoubleSide,
    uniforms: { u_time: sheetMat.uniforms.u_time, u_lightVP: letterMat.uniforms.u_lightVP },
  })

  const depthMat = new THREE.ShaderMaterial({
    vertexShader: DEPTH_VS,
    fragmentShader: DEPTH_FS,
    side: THREE.DoubleSide,
    uniforms: { u_time: sheetMat.uniforms.u_time, u_scale: letterMat.uniforms.u_scale, u_zRef: letterMat.uniforms.u_zRef },
  })
  const letterMesh = new THREE.Mesh(letters, letterMat)
  const sheetMesh = new THREE.Mesh(sheets, sheetMat)
  letterMesh.frustumCulled = sheetMesh.frustumCulled = false
  sheetMesh.renderOrder = 1
  letterMesh.renderOrder = 2
  const depthScene = new THREE.Scene()
  const depthMesh = new THREE.Mesh(sheets, depthMat)
  depthMesh.frustumCulled = false
  depthMesh.matrixAutoUpdate = false
  depthScene.add(depthMesh)
  const shadowScene = new THREE.Scene()
  const caster = new THREE.Mesh(sheets, shadowMat)
  caster.frustumCulled = false
  shadowScene.add(caster)

  return {
    P, posTex, shared, letterMesh, sheetMesh, letterMat, sheetMat, shadow, shadowScene, depth, depthScene, depthMesh,
    shadowCam: new THREE.OrthographicCamera(),
    count: n,
    dispose: () => [letters, sheets, posTex, atlas, shadow, depth, letterMat, sheetMat, shadowMat, depthMat].forEach((d) => d.dispose()),
  }
}

export default function CodeRose({ quality }) {
  const roseColor = useApp((s) => s.settings.roseColor)
  const bloomOpen = useApp((s) => s.bloomOpen)
  const roseBloomAt = useApp((s) => s.roseBloomAt)
  const bloomRose = useApp((s) => s.bloomRose)
  const camera = useThree((s) => s.camera)

  const rose = useMemo(() => buildCodeRose(), [])
  const floatRef = useRef()
  const spinRef = useRef()
  const lightRef = useRef()
  const haloRef = useRef()
  const hovered = useRef(false)
  const glowTex = useMemo(() => glowTexture(), [])
  // t: seconds of the original timeline, started when the experience begins
  const clock = useRef({ t: START, fade: 0, extra: 0, frame: 0, bloomed: false })
  const tmp = useMemo(
    () => ({ inv: new THREE.Matrix4(), v: new THREE.Vector3(), f: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), o: new THREE.Vector3(), s: new THREE.Vector3(), size: new THREE.Vector2(), clear: new THREE.Color(), far: new THREE.Color(99, 0, 0) }),
    [],
  )
  const target = useRef(petalPalette(roseColor))

  useEffect(() => () => rose.dispose(), [rose])
  useEffect(() => () => glowTex.dispose(), [glowTex])
  useEffect(() => {
    target.current = petalPalette(roseColor)
  }, [roseColor])

  /** One frame: pose the flower, light it from the key, place every character. */
  function renderFrame(state, dt) {
    const g = clock.current
    const I = live.intensity
    const t = g.t
    const u = rose.letterMat.uniforms
    // the flower at time t; a tap lets it open a little further
    g.extra = THREE.MathUtils.damp(g.extra, (live.bloom - 0.9) * 0.55, 2, dt)
    const every = quality === 'low' ? 2 : 1
    if (g.frame++ % every === 0) {
      pose(rose.P, t, bloomAt(t) + g.extra)
      rose.posTex.needsUpdate = true
      rose.shared.needsUpdate = true
    }
    // the rose turns slowly under a fixed light: work in its own space
    const spin = spinRef.current
    spin.rotation.y += dt * 0.075 * I
    spin.updateWorldMatrix(true, false)
    tmp.inv.copy(spin.matrixWorld).invert()
    u.u_eye.value.copy(state.camera.position).applyMatrix4(tmp.inv)
    u.u_key.value.copy(KEY).transformDirection(tmp.inv)
    rose.sheetMat.uniforms.u_key.value.copy(u.u_key.value)
    lightMatrix(u.u_key.value, LIGHT_TARGET, u.u_lightVP.value)
    // characters are typed on a line just below the picture
    const cam = state.camera
    cam.getWorldDirection(tmp.f)
    tmp.up.set(0, 1, 0).applyQuaternion(cam.quaternion)
    tmp.right.crossVectors(tmp.f, tmp.up).normalize()
    spin.getWorldPosition(tmp.o)
    spin.getWorldScale(tmp.s)
    const dist = cam.position.distanceTo(tmp.o)
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist
    const width = 2 * halfH * Math.min(cam.aspect, 0.75)
    u.u_srcBase.value.copy(cam.position).addScaledVector(tmp.f, dist).addScaledVector(tmp.up, -halfH * 1.06).applyMatrix4(tmp.inv)
    u.u_srcRight.value.copy(tmp.right).transformDirection(tmp.inv)
    u.u_srcScale.value = width / 1080 / tmp.s.x
    u.u_time.value = t
    rose.sheetMat.uniforms.u_time.value = t
    u.u_fade.value = g.fade
    rose.sheetMat.uniforms.u_fade.value = g.fade
    // colour changes melt from one palette into the next
    const pal = u.u_palette.value
    target.current.forEach((c, i) => {
      const k = 1 - Math.exp(-3 * dt)
      pal[i].x += (c[0] - pal[i].x) * k
      pal[i].y += (c[1] - pal[i].y) * k
      pal[i].z += (c[2] - pal[i].z) * k
    })
    // key-light shadows and fold shading, unless the device is struggling
    const gl = state.gl
    const prev = gl.getRenderTarget()
    const full = quality !== 'low'
    u.u_shadowOn.value = full ? 1 : 0
    u.u_hollow.value = full ? 1 : 0
    if (full) {
      gl.setRenderTarget(rose.shadow)
      gl.clear(true, true, false)
      gl.render(rose.shadowScene, rose.shadowCam)
    }
    // the sheets' depth, seen through the real camera, at half resolution
    gl.getDrawingBufferSize(tmp.size)
    const w = Math.max(2, tmp.size.x >> 1)
    const h = Math.max(2, tmp.size.y >> 1)
    if (rose.depth.width !== w || rose.depth.height !== h) rose.depth.setSize(w, h)
    u.u_zRef.value = dist / tmp.s.x
    rose.depthMesh.matrix.copy(spin.matrixWorld)
    rose.depthMesh.matrixWorld.copy(spin.matrixWorld)
    gl.setRenderTarget(rose.depth)
    const clear = gl.getClearColor(tmp.clear)
    const alpha = gl.getClearAlpha()
    gl.setClearColor(tmp.far, 1)
    gl.clear(true, true, false)
    gl.render(rose.depthScene, cam)
    gl.setClearColor(clear, alpha)
    gl.setRenderTarget(prev)
  }

  useFrame((state, dt) => {
    const g = clock.current
    const I = live.intensity
    const experience = useApp.getState().phase === 'experience'
    g.fade = experience ? Math.min(1, g.fade + dt * 2) : Math.max(0, g.fade - dt * 2)
    if (experience) g.t += Math.min(dt, 0.1)
    else if (g.fade === 0) g.t = START
    floatRef.current.visible = g.fade > 0
    if (g.fade === 0) return
    // move the whole rose first: the depth pass must see exactly what is drawn
    const bassT = levels.bass * I
    const age = (performance.now() - roseBloomAt) / 1000
    const kick = roseBloomAt ? Math.exp(-age * 2.4) * Math.sin(age * 9) * 0.05 : 0
    spinRef.current.scale.setScalar(SCALE * (1 + kick + bassT * 0.02))
    const hoverBoost = hovered.current ? 1 : 0
    rose.letterMat.uniforms.u_boost.value = 1 + bassT * 0.25 + hoverBoost * 0.12 + Math.max(0, kick) * 3

    const f = floatRef.current
    f.position.y = Math.sin(state.clock.elapsedTime * 0.62) * 0.07 * I
    f.rotation.z = Math.sin(state.clock.elapsedTime * 0.43) * 0.035 * I
    f.rotation.x = Math.sin(state.clock.elapsedTime * 0.31) * 0.022 * I
    renderFrame(state, dt)

    if (!g.bloomed && g.t > 11.4) {
      g.bloomed = true
      useApp.setState({ burst: { at: performance.now(), from: 'rose' } })
    }

    const grown = smooth(2, 11, g.t) * g.fade
    const lightTarget = (1.6 + bassT * 3 + hoverBoost * 1.2 + Math.max(0, kick) * 12) * grown
    lightRef.current.intensity = THREE.MathUtils.damp(lightRef.current.intensity, lightTarget, 2.5, dt)
    lightRef.current.color.copy(live.glow).lerp(WARM_RED, 0.5)
    haloRef.current.material.color.copy(live.glow)
    const haloTarget = (0.16 + bassT * 0.15 + hoverBoost * 0.06 + Math.max(0, kick) * 1.5) * grown
    haloRef.current.material.opacity = THREE.MathUtils.damp(haloRef.current.material.opacity, haloTarget, 3, dt)
  })

  const onClick = (e) => {
    if (e.delta > 8) return
    e.stopPropagation()
    bloomRose()
    const s = useApp.getState()
    const msg = s.settings.message
    if (!msg.onRose) return
    if (msg.roseNotes !== false) s.showMessage(nextNote())
    else if (msg.text.trim()) s.showMessage()
  }

  return (
    <group ref={floatRef} visible={false}>
      <group position={[0, GROUND_Y, 0]} rotation-x={TILT}>
      <sprite ref={haloRef} position={[0, HEAD_Y - GROUND_Y + 0.25, -0.8]} scale={[5.2, 5.2, 1]}>
        <spriteMaterial map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
      </sprite>
      <pointLight ref={lightRef} position={[0, HEAD_Y - GROUND_Y - 1.3, 1.5]} distance={7} decay={1.6} intensity={0} />
      <group ref={spinRef} position={[0, OFFSET - GROUND_Y, 0]} scale={SCALE}>
        <primitive object={rose.sheetMesh} />
        <primitive object={rose.letterMesh} />
      </group>
      {/* generous invisible hit-area so the bloom is easy to tap */}
      <mesh
        position={[0, HEAD_Y - GROUND_Y + 0.1, 0]}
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
    </group>
  )
}
