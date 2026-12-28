import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../../../audio/engine'
import { live } from '../../live'
import Atmosphere from '../shared/Atmosphere'
import { frondTexture, groundTexture, leafTexture, puffTexture } from '../shared/textures'
import { rng, useFppCamera, useFppLook } from '../shared/useFppLook'

// Rain Walk: first-person stroll down a muddy jungle trail at night, in the rain.
// The camera never travels: the forest scrolls toward it in two identical tiles that
// leapfrog each other, so the walk is endless and costs nothing per tree per frame.

const TILE = 60 // metres of forest in one tile
const EYE = 1.62 // eye height
const STRIDE = 0.72 // metres per step
const FOG = new THREE.Color('#15242a')
const FLASH = new THREE.Color('#9fb6d8')
const COUNTS = {
  high: { trees: 70, leaves: 150, ferns: 120, vines: 50, shrooms: 26, rain: 4200, splash: 420, mist: 10 },
  balanced: { trees: 55, leaves: 110, ferns: 90, vines: 36, shrooms: 20, rain: 2800, splash: 260, mist: 8 },
  low: { trees: 40, leaves: 70, ferns: 60, vines: 24, shrooms: 14, rain: 1600, splash: 140, mist: 5 },
}

const _o = new THREE.Object3D()
function matrix(p, r, s, order = 'XYZ') {
  _o.position.set(p[0], p[1], p[2])
  _o.rotation.set(r[0], r[1], r[2], order)
  _o.scale.set(s[0], s[1], s[2])
  _o.updateMatrix()
  return _o.matrix.clone()
}

/** One instanced draw call for a list of {matrix, color} items. */
function Batch({ geometry, material, items, shadows = false }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const m = ref.current
    items.forEach((it, i) => {
      m.setMatrixAt(i, it.matrix)
      if (it.color) m.setColorAt(i, it.color)
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [items])
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={shadows} receiveShadow={shadows} />
}

/* ---------- materials & geometry, made once per visit ---------- */
function useKit() {
  const kit = useMemo(() => {
    const leafGeo = new THREE.PlaneGeometry(0.9, 2, 2, 8)
    leafGeo.translate(0, 1, 0)
    bend(leafGeo, 0.55)
    const frondGeo = new THREE.PlaneGeometry(0.8, 1.6, 2, 8)
    frondGeo.translate(0, 0.8, 0)
    bend(frondGeo, 0.7)
    const trunkGeo = new THREE.CylinderGeometry(0.55, 1, 1, 9, 1, true)
    trunkGeo.translate(0, 0.5, 0)
    const vineGeo = new THREE.CylinderGeometry(0.02, 0.03, 1, 4, 1, true)
    vineGeo.translate(0, -0.5, 0)
    const shroomGeo = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)

    return {
      leafGeo,
      frondGeo,
      trunkGeo,
      vineGeo,
      shroomGeo,
      canopyGeo: new THREE.IcosahedronGeometry(1, 1),
      rockGeo: new THREE.DodecahedronGeometry(1, 0),
      leafMat: new THREE.MeshStandardMaterial({
        map: leafTexture(),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.38, // wet leaves catch the torch
        metalness: 0,
      }),
      frondMat: new THREE.MeshStandardMaterial({
        map: frondTexture('fern'),
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.5,
      }),
      trunkMat: new THREE.MeshStandardMaterial({ color: '#4a3e33', roughness: 0.8 }),
      canopyMat: new THREE.MeshStandardMaterial({ color: '#13281a', roughness: 0.7, flatShading: true }),
      vineMat: new THREE.MeshStandardMaterial({ color: '#1f2d1a', roughness: 0.8 }),
      rockMat: new THREE.MeshStandardMaterial({ color: '#2c3030', roughness: 0.3, flatShading: true }),
      shroomMat: new THREE.MeshStandardMaterial({ color: '#0b1f1a', emissive: '#5dffd0', emissiveIntensity: 2.2 }),
    }
  }, [])
  useEffect(
    () => () => {
      for (const v of Object.values(kit)) v.dispose?.()
    },
    [kit],
  )
  return kit
}

/** Curl a vertical plane so its tip leans forward (+z) like a drooping leaf. */
function bend(geo, amount) {
  const pos = geo.attributes.position
  let maxY = 0
  for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i))
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / maxY
    const x = pos.getX(i)
    pos.setZ(i, pos.getZ(i) + t * t * amount * maxY + Math.abs(x) * 0.25 * t) // gentle cupping too
    pos.setY(i, pos.getY(i) * (1 - t * t * amount * 0.25))
  }
  geo.computeVertexNormals()
}

/* ---------- one 60 m slice of forest (local z from -TILE to 0) ---------- */
function useTile(seed, n) {
  return useMemo(() => {
    const r = rng(seed)
    const side = () => (r() < 0.5 ? -1 : 1)
    const between = (a, b) => a + r() * (b - a)
    const tint = (base, spread) => new THREE.Color(base).offsetHSL(between(-spread, spread) * 0.3, between(-spread, spread), between(-spread, spread))
    const out = { trunks: [], canopy: [], leaves: [], fronds: [], vines: [], shrooms: [], rocks: [], mist: [] }

    for (let i = 0; i < n.trees; i++) {
      const x = side() * (2.3 + Math.pow(r(), 1.3) * 17)
      const z = -r() * TILE
      const h = between(9, 19)
      const rad = between(0.16, 0.42) * (Math.abs(x) > 8 ? 1.3 : 1)
      out.trunks.push({ matrix: matrix([x, 0, z], [between(-0.05, 0.05), r() * 6, between(-0.06, 0.06)], [rad, h, rad]), color: tint('#2b241d', 0.25) })
      for (let k = 0; k < 3; k++) {
        const s = between(2.2, 4.6)
        out.canopy.push({
          matrix: matrix([x + between(-2, 2), h - between(0, 2.5), z + between(-2, 2)], [r() * 3, r() * 3, 0], [s, s * 0.55, s]),
          color: tint('#13281a', 0.3),
        })
      }
      // buttress shrubs at the foot of big trees
      if (r() < 0.5) {
        const yaw = r() * Math.PI * 2
        for (let k = 0; k < 4; k++) {
          const a = yaw + (k / 4) * Math.PI * 2
          out.fronds.push({
            matrix: matrix([x, 0, z], [between(0.7, 1.1), a, 0], [1.2, between(0.9, 1.3), 1], 'YXZ'),
            color: tint('#6f9a5f', 0.25),
          })
        }
      }
    }

    for (let i = 0; i < n.leaves; i++) {
      const x = side() * (1.9 + Math.pow(r(), 1.6) * 7)
      const s = between(0.5, 1.15)
      const yaw = Math.atan2(-x, 0) + between(-1.2, 1.2) // mostly face toward the trail
      out.leaves.push({
        matrix: matrix([x, between(0, 1.2), -r() * TILE], [between(0.25, 0.95), yaw, between(-0.3, 0.3)], [s, s, s], 'YXZ'),
        color: tint('#d8f0c8', 0.2),
      })
    }

    for (let i = 0; i < n.ferns; i++) {
      const x = side() * (1.3 + Math.pow(r(), 1.2) * 8)
      const z = -r() * TILE
      const s = between(0.6, 1.25)
      const fronds = 6 + Math.floor(r() * 3)
      const yaw0 = r() * Math.PI * 2
      const color = tint('#b8e0a0', 0.25)
      for (let k = 0; k < fronds; k++) {
        out.fronds.push({
          matrix: matrix([x, 0, z], [between(0.55, 1.15), yaw0 + (k / fronds) * Math.PI * 2 + between(-0.2, 0.2), 0], [s, s * between(0.85, 1.15), s], 'YXZ'),
          color,
        })
      }
    }

    for (let i = 0; i < n.vines; i++) {
      const len = between(3, 10)
      out.vines.push({ matrix: matrix([between(-7, 7), 14, -r() * TILE], [between(-0.04, 0.04), 0, between(-0.04, 0.04)], [1, len, 1]) })
    }

    for (let i = 0; i < n.shrooms; i++) {
      const x = side() * between(1.5, 5)
      const z = -r() * TILE
      const cluster = 2 + Math.floor(r() * 3)
      for (let k = 0; k < cluster; k++) {
        const s = between(0.04, 0.09)
        out.shrooms.push({
          matrix: matrix([x + between(-0.25, 0.25), between(0.02, 0.12), z + between(-0.25, 0.25)], [0, 0, 0], [s, s * 0.6, s]),
          color: new THREE.Color().setHSL(between(0.42, 0.52), 0.9, 0.6),
        })
      }
    }

    for (let i = 0; i < 18; i++) {
      const s = between(0.12, 0.5)
      out.rocks.push({ matrix: matrix([side() * between(1.2, 4), s * 0.2, -r() * TILE], [r() * 3, r() * 3, r() * 3], [s, s * 0.6, s]) })
    }

    for (let i = 0; i < n.mist; i++) {
      out.mist.push({ pos: [between(-9, 9), between(0.5, 1.6), -r() * TILE], scale: [between(7, 13), between(2.2, 3.6), 1] })
    }
    return out
  }, [seed, n])
}

function ForestTile({ kit, tile, quality }) {
  const shadows = false
  const puff = puffTexture()
  return (
    <>
      <Batch geometry={kit.trunkGeo} material={kit.trunkMat} items={tile.trunks} shadows={shadows} />
      <Batch geometry={kit.canopyGeo} material={kit.canopyMat} items={tile.canopy} />
      <Batch geometry={kit.leafGeo} material={kit.leafMat} items={tile.leaves} />
      <Batch geometry={kit.frondGeo} material={kit.frondMat} items={tile.fronds} />
      <Batch geometry={kit.vineGeo} material={kit.vineMat} items={tile.vines} />
      <Batch geometry={kit.shroomGeo} material={kit.shroomMat} items={tile.shrooms} />
      <Batch geometry={kit.rockGeo} material={kit.rockMat} items={tile.rocks} />
      {quality !== 'low' &&
        tile.mist.map((m, i) => (
          <sprite key={i} position={m.pos} scale={m.scale}>
            <spriteMaterial map={puff} color="#7d968e" transparent opacity={0.09} depthWrite={false} fog />
          </sprite>
        ))}
    </>
  )
}

/** Two copies of the tile, leapfrogging as we walk. */
function Forest({ walk, quality }) {
  const kit = useKit()
  const tile = useTile(42, COUNTS[quality] || COUNTS.balanced)
  const a = useRef()
  const b = useRef()
  useFrame(() => {
    const off = walk.current.dist % TILE
    a.current.position.z = off
    b.current.position.z = off - TILE
    // mushrooms breathe with the music
    kit.shroomMat.emissiveIntensity = 1.6 + levels.bass * 2.2 + Math.sin(live.time * 1.3) * 0.25
  })
  return (
    <>
      <group ref={a}>
        <ForestTile kit={kit} tile={tile} quality={quality} />
      </group>
      <group ref={b}>
        <ForestTile kit={kit} tile={tile} quality={quality} />
      </group>
    </>
  )
}

/* ---------- the trail and the forest floor ---------- */
function Ground({ walk }) {
  const mud = useMemo(() => {
    const t = groundTexture('mud', {
      base: '#2a2119',
      marks: ['#3a2e22', '#1c1610', '#463826', '#2f3a24', '#15110c'],
      count: 7000,
      maxR: 4,
    }).clone()
    t.needsUpdate = true
    t.repeat.set(1, 140 / 2.6)
    return t
  }, [])
  const litter = useMemo(() => {
    const t = groundTexture('litter', {
      base: '#1a2414',
      marks: ['#2b3a1c', '#3d3220', '#132010', '#4a3a22', '#26341a', '#0d140a'],
      count: 12000,
      maxR: 5,
    }).clone()
    t.needsUpdate = true
    t.repeat.set(60 / 4, 140 / 4)
    return t
  }, [])
  useEffect(
    () => () => {
      mud.dispose()
      litter.dispose()
    },
    [mud, litter],
  )
  useFrame(() => {
    const d = walk.current.dist
    mud.offset.y = d / 2.6
    litter.offset.y = d / 4
  })
  return (
    <group rotation-x={-Math.PI / 2}>
      <mesh position={[0, 60, 0.004]}>
        <planeGeometry args={[2.6, 140]} />
        <meshStandardMaterial map={mud} roughness={0.42} metalness={0.05} color="#9a8a7a" />
      </mesh>
      <mesh position={[0, 60, 0]}>
        <planeGeometry args={[60, 140]} />
        <meshStandardMaterial map={litter} roughness={0.9} color="#8a9a80" />
      </mesh>
    </group>
  )
}

/* ---------- rain: thousands of streaks, animated entirely on the GPU ---------- */
function Rain({ walk, count }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uWalk: { value: 0 }, uFlash: { value: 0 }, uColor: { value: new THREE.Color('#7f98b4') } },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uWalk;
          attribute vec4 aSeed; attribute float aEnd;
          varying float vAlpha;
          const vec3 BOX = vec3(18.0, 12.0, 26.0);
          void main() {
            float speed = 9.0 + aSeed.w * 3.5;
            vec3 p;
            p.x = (aSeed.x - 0.5) * BOX.x;
            p.y = mod(aSeed.y * BOX.y - uTime * speed, BOX.y) - 1.5;
            p.z = mod(aSeed.z * BOX.z + uWalk, BOX.z) - BOX.z + 3.0;
            vec3 vel = vec3(0.7, -speed, 1.2);
            p -= vel * 0.045 * aEnd;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float d = -mv.z;
            vAlpha = (1.0 - aEnd * 0.85) * smoothstep(0.4, 2.5, d) * (1.0 - smoothstep(9.0, 22.0, d));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uFlash;
          varying float vAlpha;
          void main() { gl_FragColor = vec4(uColor * (1.0 + uFlash * 4.0), vAlpha * 0.55); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const seed = new Float32Array(count * 2 * 4)
    const end = new Float32Array(count * 2)
    const r = rng(9)
    for (let i = 0; i < count; i++) {
      const s = [r(), r(), r(), r()]
      seed.set(s, i * 8)
      seed.set(s, i * 8 + 4)
      end[i * 2 + 1] = 1
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
    return g
  }, [count])
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime
    mat.uniforms.uWalk.value = walk.current.dist
    mat.uniforms.uFlash.value = walk.current.flash
  })
  return <lineSegments geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />
}

/* ---------- little splash rings where drops hit the trail ---------- */
function Splashes({ walk, count }) {
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uWalk: { value: 0 }, uScale: { value: 500 }, uFlash: { value: 0 } },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uWalk; uniform float uScale;
          attribute vec3 aSeed;
          varying float vT;
          float hash(float n) { return fract(sin(n) * 43758.5453); }
          void main() {
            float rate = 1.4 + aSeed.z * 1.4;
            float cyc = uTime * rate + aSeed.z * 17.0;
            float k = floor(cyc);
            vT = fract(cyc);
            float rx = hash(k * 12.9898 + aSeed.x * 78.233);
            float rz = hash(k * 39.3468 + aSeed.y * 11.135);
            vec3 p = vec3((rx - 0.5) * 2.0, 0.02, 0.0);
            p.x *= rx < 0.7 ? 1.25 : 6.0; // most on the trail, some in the undergrowth
            p.z = mod(rz * 24.0 + uWalk, 24.0) - 21.0;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = uScale * (0.03 + vT * 0.09) / max(0.5, -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uFlash;
          varying float vT;
          void main() {
            vec2 c = gl_PointCoord * 2.0 - 1.0;
            c.y *= 2.6;
            float r = length(c);
            float ring = smoothstep(0.55, 0.8, r) * (1.0 - smoothstep(0.8, 1.0, r));
            float a = ring * (1.0 - vT) * 0.32;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vec3(0.62, 0.72, 0.82) * (1.0 + uFlash * 3.0), a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const seed = new Float32Array(count * 3)
    const r = rng(21)
    for (let i = 0; i < count * 3; i++) seed[i] = r()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
    return g
  }, [count])
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime
    mat.uniforms.uWalk.value = walk.current.dist
    mat.uniforms.uFlash.value = walk.current.flash
    mat.uniforms.uScale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
  })
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />
}

/* ---------- lights, torch and lightning ---------- */
function Lights({ walk }) {
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  const rig = useRef()
  const torch = useRef()
  const aim = useRef()
  const sky = useRef()
  const hemi = useRef()
  const st = useRef({ next: 5 + Math.random() * 5, t: -1, strength: 1 })
  const tmp = useMemo(() => new THREE.Color(), [])

  useEffect(() => {
    torch.current.target = aim.current
  }, [])

  useFrame((_, dt) => {
    // the torch is held a little low and to the right, and lags the head a touch
    rig.current.position.copy(camera.position)
    rig.current.quaternion.slerp(camera.quaternion, Math.min(1, dt * 7))

    const s = st.current
    s.next -= dt
    if (s.next <= 0 && s.t < 0) {
      s.t = 0
      s.next = 9 + Math.random() * 16
      s.strength = 0.55 + Math.random() * 0.6
    }
    let f = 0
    if (s.t >= 0) {
      s.t += dt
      const t = s.t
      const g = (c, w) => Math.exp(-(((t - c) / w) ** 2))
      f = Math.max(g(0.02, 0.05), 0.55 * g(0.2, 0.05), 0.95 * g(0.36, 0.09), 0.35 * g(0.62, 0.12)) * s.strength
      if (t > 1.3) s.t = -1
    }
    walk.current.flash = f
    sky.current.intensity = 0.35 + f * 7
    hemi.current.intensity = 0.7 + f * 2.2
    if (scene.fog) {
      tmp.copy(FOG).lerp(FLASH, Math.min(0.75, f * 0.6))
      scene.fog.color.copy(tmp)
      gl.setClearColor(tmp)
    }
  })

  return (
    <>
      <ambientLight intensity={0.12} color="#3d5a66" />
      <hemisphereLight ref={hemi} args={['#4a6a8a', '#0e160f', 0.7]} />
      <directionalLight ref={sky} position={[-4, 12, -8]} color="#a9c0ff" intensity={0.35} />
      <group ref={rig}>
        <spotLight ref={torch} position={[0.28, -0.32, 0.1]} angle={0.5} penumbra={0.75} intensity={26} decay={1.5} distance={34} color="#ffe6c2" />
        <object3D ref={aim} position={[0, -1.25, -9]} />
      </group>
    </>
  )
}

/* ---------- the walker: forward motion, footsteps and looking around ---------- */
function Walker({ walk }) {
  const camera = useFppCamera({ fov: 62, portraitFov: 80, near: 0.05, far: 160 })
  const { look, update } = useFppLook({ maxYaw: 1.2, maxPitch: 0.5 })
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const w = walk.current
    const target = 0.7 + 0.42 * THREE.MathUtils.clamp(live.intensity, 0, 1.5)
    w.speed = THREE.MathUtils.damp(w.speed, target, 0.8, dt)
    w.dist += w.speed * dt
    update(dt)
    const step = w.dist / STRIDE
    const t = state.clock.elapsedTime
    const L = look.current
    const bob = w.speed / 1.12
    camera.position.set(Math.sin(step * Math.PI) * 0.035 * bob, EYE + Math.cos(step * Math.PI * 2) * 0.028 * bob, 0)
    camera.rotation.set(
      -0.06 + L.pitch + Math.sin(step * Math.PI * 2 + 0.6) * 0.006 * bob,
      L.yaw + Math.sin(t * 0.11) * 0.06 + Math.sin(t * 0.037) * 0.04,
      Math.sin(step * Math.PI) * 0.008 * bob,
    )
  })
  return null
}

export default function JungleScene({ quality }) {
  const walk = useRef({ dist: 0, speed: 0, flash: 0 })
  const n = COUNTS[quality] || COUNTS.balanced
  return (
    <>
      <Atmosphere color={FOG} density={0.055} />
      <Walker walk={walk} />
      <Lights walk={walk} />
      <Environment resolution={32} frames={1} environmentIntensity={0.5}>
        <color attach="background" args={['#05090c']} />
        <Lightformer form="rect" intensity={1.2} color="#6f8fb8" position={[0, 6, -8]} scale={[14, 4, 1]} />
        <Lightformer form="circle" intensity={2} color="#ffe0b8" position={[0, 0, 6]} scale={2} />
      </Environment>
      <Ground walk={walk} />
      <Forest walk={walk} quality={quality} />
      <Rain walk={walk} count={n.rain} />
      <Splashes walk={walk} count={n.splash} />
    </>
  )
}
