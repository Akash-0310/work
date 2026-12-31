// A code sculpture: an object built out of the characters of its own source code,
// typed in, flown into place and lit, like FORM//FLUX's episodes
// (https://github.com/Sxnjiq/formflux, MIT, see ../LICENSE-formflux.txt).
// The engine is shared; each episode (../episodes) only says what to grow and how.
// It keeps the classic rose's manners: tap for a note, music makes it glow.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { levels } from '../../../audio/engine'
import { nextNote } from '../../../lib/notes'
import { useApp } from '../../../store/useApp'
import { live } from '../../live'
import { glowTexture } from '../../rose/textures'
import { CELL, DENSE, RAMP, SPARSE, glyphAtlas, layers } from './atlas'
import { smooth } from './math'
import { TEX_W } from './prepare'
import { DEPTH_FS, DEPTH_VS, LETTER_FS, LETTER_VS, RESOLVE_FS, RESOLVE_VS, SHADOW_FS, SHADOW_VS, SHEET_FS, SHEET_VS } from './shaders'

const GROUND_Y = -3.45 // the moonlit ground, in scene units
const DRIFT_CYCLE = 30 // the original drifts once; live sculptures repeat every 30 s
const WARM_RED = new THREE.Color('#ff3355')
// ?roset=12 starts the clock at 12 s (to look at a moment without waiting)
const START = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('roset')) || 0

/** Orthographic view from the key light, for the shadow map (Lights.matrix). */
function lightMatrix(key, target, span, out) {
  const d = key.clone().normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(d).normalize()
  const up = d.clone().cross(right)
  const rows = [right.multiplyScalar(1 / span), up.multiplyScalar(1 / span), d.clone().multiplyScalar(-1 / span / 2)]
  const tr = rows.map((r) => -r.dot(target))
  out.set(rows[0].x, rows[0].y, rows[0].z, tr[0], rows[1].x, rows[1].y, rows[1].z, tr[1], rows[2].x, rows[2].y, rows[2].z, tr[2], 0, 0, 0, 1)
  return out
}

/** Turn the worker's arrays into meshes and materials (the drawing half of the Studio). */
function assemble({ info, arrays }, color) {
  const { P, corner, weight, a, b, c, vertexBirth, vertexPart, index } = arrays
  const { vertices, texH, count: n } = info

  // one quad per character
  const letters = new THREE.InstancedBufferGeometry()
  letters.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3))
  letters.setIndex([0, 1, 2, 2, 1, 3])
  letters.instanceCount = n
  // what never changes about each character, one texel each
  const rows = Math.ceil(n / TEX_W)
  const perLetter = (data) => {
    const full = new Float32Array(TEX_W * rows * 4)
    full.set(data.length > full.length ? data.subarray(0, full.length) : data)
    const t = new THREE.DataTexture(full, TEX_W, rows, THREE.RGBAFormat, THREE.FloatType)
    t.needsUpdate = true
    return t
  }
  const facts = [corner, weight, a, b, c].map(perLetter)
  // and what is worked out for each of them every frame (see RESOLVE_FS)
  const resolved = new THREE.WebGLRenderTarget(TEX_W, rows, {
    count: 4,
    type: THREE.FloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
  })

  // the posed sheets live in a float texture, read by the characters and the sheets alike
  const posTex = new THREE.DataTexture(P, TEX_W, texH, THREE.RGBAFormat, THREE.FloatType)
  posTex.minFilter = posTex.magFilter = THREE.NearestFilter
  posTex.needsUpdate = true
  const sheets = new THREE.BufferGeometry()
  const indexOf = new Float32Array(vertices)
  for (let i = 0; i < vertices; i++) indexOf[i] = i
  sheets.setAttribute('position', new THREE.BufferAttribute(indexOf, 1)) // the vertex index, read from the texture
  sheets.setAttribute('a_birth', new THREE.BufferAttribute(vertexBirth, 1))
  sheets.setAttribute('a_part', new THREE.BufferAttribute(vertexPart, 1))
  sheets.setIndex(new THREE.BufferAttribute(index, 1))

  const atlas = glyphAtlas()
  const shadow = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true })
  shadow.depthTexture = new THREE.DepthTexture(1024, 1024)
  shadow.depthTexture.type = THREE.UnsignedIntType
  // view depth of the sheets: hides characters behind them, shades the folds
  const depth = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true })
  depth.texture.minFilter = depth.texture.magFilter = THREE.NearestFilter
  depth.texture.generateMipmaps = false

  const lights = info.lights
  const palette = Array.from({ length: 48 }, () => new THREE.Vector3())
  const target = []
  const setPalette = (id, now) => {
    target.length = 0
    const rows = info.palettes[id] || info.palettes.crimson || info.palettes.default
    rows.forEach((part, k) => part.forEach((rgb, j) => (target[k * 3 + j] = rgb)))
    if (now) target.forEach((rgb, i) => palette[i].set(...rgb))
  }
  setPalette(color, true)
  const perPart = (f) => Array.from({ length: 16 }, (_, i) => (info.parts[i] ? f(info.parts[i]) : 0))
  const shared = {
    u_pos: { value: posTex },
    u_posW: { value: TEX_W },
    u_time: { value: 0 },
    u_settle: { value: new THREE.Vector2(...info.settle) },
    u_lightVP: { value: new THREE.Matrix4() },
    u_palette: { value: palette },
    u_key: { value: new THREE.Vector3() },
    u_eye: { value: new THREE.Vector3() },
    u_fade: { value: 0 },
    u_scale: { value: 1 },
    u_zRef: { value: 0 },
  }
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
      u_posW: shared.u_posW,
      u_atlas: { value: atlas },
      u_rPos: { value: resolved.textures[0] },
      u_rRight: { value: resolved.textures[1] },
      u_rUp: { value: resolved.textures[2] },
      u_rColor: { value: resolved.textures[3] },
    },
  })
  const resolveMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: RESOLVE_VS,
    fragmentShader: RESOLVE_FS,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {
      ...shared,
      u_corner: { value: facts[0] },
      u_weight: { value: facts[1] },
      u_a: { value: facts[2] },
      u_b: { value: facts[3] },
      u_c: { value: facts[4] },
      u_count: { value: n },
      u_modelView: { value: new THREE.Matrix4() },
      u_projection: { value: new THREE.Matrix4() },
      u_shadow: { value: shadow.depthTexture },
      u_shadowOn: { value: 1 },
      u_gain: { value: new THREE.Vector4(lights.keyGain, lights.ambient, lights.rim, lights.through) },
      u_cell: { value: CELL },
      u_life: { value: info.sparkle },
      u_boost: { value: 1 },
      u_cycle: { value: DRIFT_CYCLE },
      u_nearOn: { value: info.nearTint ? 1 : 0 },
      u_ramped: { value: perPart((p) => (p.ramp ? 1 : 0)) },
      u_swap: { value: new THREE.Vector2(...info.swap) },
      // a word-only sculpture swaps, ramps and re-types among its own letters
      u_dense: { value: layers(info.letters ? eight(info.letters) : DENSE) },
      u_sparse: { value: layers(info.letters ? eight(info.letters) : SPARSE) },
      u_ramp: { value: layers(info.letters ? eight(info.letters) : RAMP) },
      u_lettersOnly: { value: info.letters ? 1 : 0 },
      u_srcBase: { value: new THREE.Vector3() },
      u_srcRight: { value: new THREE.Vector3(1, 0, 0) },
      u_srcScale: { value: 0.002 },
      u_depth: { value: depth.texture },
      u_hollow: { value: 1 },
    },
  })
  const sheetMat = new THREE.ShaderMaterial({
    vertexShader: SHEET_VS,
    fragmentShader: SHEET_FS,
    side: THREE.DoubleSide,
    toneMapped: false,
    depthWrite: false, // characters are hidden by the depth pass, whole, never cut
    uniforms: { ...shared, u_fill: { value: info.fill }, u_relief: { value: perPart((p) => p.relief) } },
  })
  const shadowMat = new THREE.ShaderMaterial({ vertexShader: SHADOW_VS, fragmentShader: SHADOW_FS, side: THREE.DoubleSide, uniforms: shared })
  const depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS, side: THREE.DoubleSide, uniforms: shared })

  const letterMesh = new THREE.Mesh(letters, letterMat)
  const sheetMesh = new THREE.Mesh(sheets, sheetMat)
  const caster = new THREE.Mesh(sheets, shadowMat)
  const depthMesh = new THREE.Mesh(sheets, depthMat)
  // `position` holds vertex indices, not coordinates: give three fixed bounds
  // so it never computes them, and keep these meshes out of raycasting.
  for (const g of [letters, sheets]) {
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e4, -1e4, -1e4), new THREE.Vector3(1e4, 1e4, 1e4))
  }
  for (const m of [letterMesh, sheetMesh, caster, depthMesh]) {
    m.frustumCulled = false
    m.raycast = () => {}
  }
  sheetMesh.renderOrder = 1
  letterMesh.renderOrder = 2
  depthMesh.matrixAutoUpdate = false
  const shadowScene = new THREE.Scene().add(caster)
  const depthScene = new THREE.Scene().add(depthMesh)
  const resolveQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), resolveMat)
  resolveQuad.frustumCulled = false
  const resolveScene = new THREE.Scene().add(resolveQuad)

  // where it stands in the moonlit scene
  const place = info.place
  const scale = place.scale
  const pivotY = place.hover ?? GROUND_Y
  const liftY = place.hover !== undefined ? 0 : -place.ground * scale
  const headY = liftY + (place.head ?? 0) * scale
  // towards the key light, leaned with the sculpture so it falls on it as in the original
  const key = new THREE.Vector3(...lights.key).normalize().applyAxisAngle(new THREE.Vector3(1, 0, 0), place.tilt)

  return {
    info,
    posTex,
    spare: new Float32Array(P.length), // the buffer the worker fills while the other is shown
    letterMesh,
    sheetMesh,
    resolveMat,
    resolved,
    resolveScene,
    shared,
    shadow,
    shadowScene,
    depth,
    depthScene,
    depthMesh,
    shadowCam: new THREE.OrthographicCamera(),
    setPalette,
    palette,
    target,
    lights,
    lightTarget: new THREE.Vector3(...info.lightTarget),
    key,
    place,
    pivotY,
    liftY,
    headY,
    dispose: () => [letters, sheets, posTex, atlas, shadow, depth, resolved, ...facts, resolveQuad.geometry, resolveMat, letterMat, sheetMat, shadowMat, depthMat].forEach((d) => d.dispose()),
  }
}

/** A code sculpture by id (see ../episodes): built in a worker, then brought to life. */
/** A word repeated (or cut) to exactly eight characters, for the shader's swap tables. */
const eight = (w) => w.repeat(Math.ceil(8 / w.length)).slice(0, 8)

export default function Sculpture({ id, quality }) {
  const [sculpture, setSculpture] = useState(null)
  const worker = useRef(null)

  useEffect(() => {
    const w = new Worker(new URL('./poseWorker.js', import.meta.url), { type: 'module' })
    worker.current = w
    let built = null
    w.onmessage = ({ data }) => {
      if (data.type === 'built') {
        built = assemble(data, useApp.getState().settings.roseColor)
        built.worker = w
        setSculpture(built)
      } else if (data.type === 'posed' && built) {
        // show the new pose; the one it replaces goes back for the next frame
        const shown = built.posTex.image.data
        built.posTex.image.data = data.buffer
        built.posTex.needsUpdate = true
        built.spare = shown
        built.busy = false
      } else if (data.type === 'error') console.error('code sculpture:', data.message)
    }
    w.postMessage({ type: 'build', id })
    return () => {
      w.terminate()
      built?.dispose()
      setSculpture(null)
    }
  }, [id])

  return sculpture ? <Live sculpture={sculpture} quality={quality} /> : null
}

function Live({ sculpture, quality }) {
  const roseColor = useApp((s) => s.settings.roseColor)
  const roseBloomAt = useApp((s) => s.roseBloomAt)
  const bloomRose = useApp((s) => s.bloomRose)
  const { info, place } = sculpture
  const floatRef = useRef()
  const spinRef = useRef()
  const lightRef = useRef()
  const haloRef = useRef()
  const hovered = useRef(false)
  const glowTex = useMemo(() => glowTexture(), [])
  // t: seconds of the original timeline, started when the experience begins
  const clock = useRef({ t: START, fade: 0, extra: 0, frame: 0, posed: -1, bloomed: false })
  const tmp = useMemo(
    () => ({
      inv: new THREE.Matrix4(),
      f: new THREE.Vector3(),
      up: new THREE.Vector3(),
      right: new THREE.Vector3(),
      o: new THREE.Vector3(),
      s: new THREE.Vector3(),
      size: new THREE.Vector2(),
      clear: new THREE.Color(),
      far: new THREE.Color(99, 0, 0),
    }),
    [],
  )

  useEffect(() => () => glowTex.dispose(), [glowTex])
  useEffect(() => {
    if (info.colorable) sculpture.setPalette(roseColor, false)
  }, [roseColor, info, sculpture])

  /** One frame: pose the sculpture, light it from the key, place every character. */
  function renderFrame(state, dt) {
    const g = clock.current
    const I = live.intensity
    const t = g.t
    const u = sculpture.resolveMat.uniforms
    const sh = sculpture.shared
    // the object at time t; a tap lets a rose open a little further
    g.extra = THREE.MathUtils.damp(g.extra, (live.bloom - 0.9) * 0.55, 2, dt)
    // the worker poses the next frame while this one is drawn
    const tick = info.poseHz ? Math.floor(t * info.poseHz) : g.frame
    const every = quality === 'low' ? 2 : 1
    if (!sculpture.busy && tick !== g.posed && g.frame % every === 0) {
      const buffer = sculpture.spare
      sculpture.busy = true
      sculpture.spare = null
      sculpture.worker.postMessage({ type: 'pose', t, extra: info.bloomable ? g.extra : 0, buffer }, [buffer.buffer])
      g.posed = tick
    }
    g.frame++
    // the sculpture turns under a fixed light: work in its own space
    const spin = spinRef.current
    if (place.spin) spin.rotation.y += dt * place.spin * I
    else spin.rotation.y = (place.sway ?? 0) * Math.sin(0.12 * t)
    spin.updateWorldMatrix(true, false)
    tmp.inv.copy(spin.matrixWorld).invert()
    sh.u_eye.value.copy(state.camera.position).applyMatrix4(tmp.inv)
    sh.u_key.value.copy(sculpture.key).transformDirection(tmp.inv)
    lightMatrix(sh.u_key.value, sculpture.lightTarget, sculpture.lights.span, sh.u_lightVP.value)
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
    sh.u_scale.value = tmp.s.x
    sh.u_time.value = t
    sh.u_fade.value = g.fade
    // colour changes melt from one palette into the next
    const k = 1 - Math.exp(-3 * dt)
    sculpture.target.forEach((rgb, i) => {
      const p = sculpture.palette[i]
      p.x += (rgb[0] - p.x) * k
      p.y += (rgb[1] - p.y) * k
      p.z += (rgb[2] - p.z) * k
    })
    // key-light shadows and fold shading, unless the device is struggling
    const gl = state.gl
    const prev = gl.getRenderTarget()
    const full = quality !== 'low'
    u.u_shadowOn.value = full ? 1 : 0
    u.u_hollow.value = full ? info.hollow : 0
    if (full) {
      gl.setRenderTarget(sculpture.shadow)
      gl.clear(true, true, false)
      gl.render(sculpture.shadowScene, sculpture.shadowCam)
    }
    // the sheets' depth, seen through the real camera, at half resolution
    gl.getDrawingBufferSize(tmp.size)
    const w = Math.max(2, tmp.size.x >> 1)
    const h = Math.max(2, tmp.size.y >> 1)
    if (sculpture.depth.width !== w || sculpture.depth.height !== h) sculpture.depth.setSize(w, h)
    sh.u_zRef.value = dist / tmp.s.x
    sculpture.depthMesh.matrix.copy(spin.matrixWorld)
    sculpture.depthMesh.matrixWorld.copy(spin.matrixWorld)
    gl.setRenderTarget(sculpture.depth)
    const clear = gl.getClearColor(tmp.clear)
    const alpha = gl.getClearAlpha()
    gl.setClearColor(tmp.far, 1)
    gl.clear(true, true, false)
    gl.render(sculpture.depthScene, cam)
    gl.setClearColor(clear, alpha)
    // every character once, now that the sheets' depth is known
    u.u_modelView.value.multiplyMatrices(cam.matrixWorldInverse, spin.matrixWorld)
    u.u_projection.value.copy(cam.projectionMatrix)
    gl.setRenderTarget(sculpture.resolved)
    gl.render(sculpture.resolveScene, sculpture.shadowCam)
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
    // move the whole sculpture first: the depth pass must see exactly what is drawn
    const bassT = levels.bass * I
    const age = (performance.now() - roseBloomAt) / 1000
    const kick = roseBloomAt ? Math.exp(-age * 2.4) * Math.sin(age * 9) * 0.05 : 0
    spinRef.current.scale.setScalar(place.scale * (1 + kick + bassT * 0.02))
    const hoverBoost = hovered.current ? 1 : 0
    sculpture.resolveMat.uniforms.u_boost.value = 1 + bassT * 0.25 + hoverBoost * 0.12 + Math.max(0, kick) * 3
    const f = floatRef.current
    const e = state.clock.elapsedTime
    const bob = place.hover !== undefined ? 1 : 0.4 // planted things barely move
    f.position.y = Math.sin(e * 0.62) * 0.07 * I * bob
    f.rotation.z = Math.sin(e * 0.43) * 0.035 * I * bob
    f.rotation.x = Math.sin(e * 0.31) * 0.022 * I * bob
    renderFrame(state, dt)

    if (!g.bloomed && info.burstAt && g.t > info.burstAt) {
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

  const { pivotY, liftY, headY } = sculpture
  return (
    <group ref={floatRef} visible={false}>
      <group position={[0, pivotY, 0]} rotation-x={place.tilt}>
        <sprite ref={haloRef} position={[0, headY + 0.25, -0.8]} scale={[5.2, 5.2, 1]}>
          <spriteMaterial map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
        </sprite>
        <pointLight ref={lightRef} position={[0, headY - 1.3, 1.5]} distance={7} decay={1.6} intensity={0} />
        <group ref={spinRef} position={[0, liftY, 0]} scale={place.scale}>
          <primitive object={sculpture.sheetMesh} />
          <primitive object={sculpture.letterMesh} />
        </group>
        {/* generous invisible hit-area so it is easy to tap */}
        <mesh
          position={[0, headY + 0.1, 0]}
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
          <sphereGeometry args={[place.hit ?? 1.25, 16, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      </group>
    </group>
  )
}
