import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../../../audio/engine'
import Atmosphere from '../shared/Atmosphere'
import { frondTexture, groundTexture, streakCloudTexture } from '../shared/textures'
import { rng, useFppCamera, useFppLook } from '../shared/useFppLook'

// Sunset Beach: sitting on warm sand at the water's edge, watching the sun go down.
// Sky and sea are shaders that share one sky function, so the water reflects exactly
// the sky you see. The beach height is an analytic function the sea also knows,
// which is how the water finds the shoreline, foams and washes up the sand.

const SLOPE = 0.085 // beach rise per metre inland
const SEAT = new THREE.Vector3(0, 0, 4) // where we sit
const SIT_HEIGHT = 0.95
const SUN_START = 5.5 // degrees above the horizon on arrival
const SUN_END = 0.7
const SUN_MINUTES = 8 // how long the sun takes to settle onto the sea
const SKY = {
  zenith: new THREE.Color('#1b2258'),
  mid: new THREE.Color('#8c4c84'),
  horizon: new THREE.Color('#ff9560'),
  glow: new THREE.Color('#ff5a34'),
  sun: new THREE.Color('#ffd08a'),
}

// shoreline z for a given x: a gentle bay that curves toward us at the sides
const shoreZ = (x) => -2 + 1.2 * Math.sin(x * 0.09) + 0.0012 * x * x
const duneAt = (x, z) => {
  const inland = z - shoreZ(x)
  const k = THREE.MathUtils.smoothstep(inland, 6, 14)
  return k * (0.35 * Math.sin(x * 0.11 + z * 0.07) + 0.22 * Math.sin(x * 0.27 - z * 0.19) + 0.12 * Math.sin(x * 0.53 + z * 0.31))
}
const sandY = (x, z) => SLOPE * (z - shoreZ(x)) + duneAt(x, z)

/* ---------- GLSL shared by sky and sea ---------- */
const SKY_GLSL = /* glsl */ `
  uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSun;
  vec3 skyColor(vec3 d, float withSun) {
    float h = d.y;
    float hh = max(h, 0.0);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.2, hh));
    col = mix(col, uZenith, smoothstep(0.14, 0.7, hh));
    float s = max(dot(d, uSunDir), 0.0);
    float band = exp(-hh * 13.0);
    col = mix(col, uGlow, band * (0.3 + 0.7 * pow(s, 5.0)));
    col += uSun * (pow(s, 10.0) * 0.32 + pow(s, 140.0) * 0.7);
    col += uSun * withSun * smoothstep(0.99955, 0.99982, s) * 9.0;
    col = mix(col, uHorizon * 0.62 + uGlow * 0.08, smoothstep(0.0, -0.06, h));
    return col;
  }
`
const skyUniforms = (sunDir) => ({
  uSunDir: { value: sunDir },
  uZenith: { value: SKY.zenith },
  uMid: { value: SKY.mid },
  uHorizon: { value: SKY.horizon },
  uGlow: { value: SKY.glow },
  uSun: { value: SKY.sun },
})

function Sky({ sunDir }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: skyUniforms(sunDir),
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${SKY_GLSL}
          varying vec3 vDir;
          void main() { gl_FragColor = vec4(skyColor(normalize(vDir), 1.0), 1.0); }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [sunDir],
  )
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef()
  const camera = useThree((s) => s.camera)
  useFrame(() => ref.current.position.copy(camera.position))
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[1800, 48, 24]} />
    </mesh>
  )
}

/* ---------- the sea ---------- */
function Sea({ sunDir, quality }) {
  const geo = useMemo(() => {
    const [sx, sz] = quality === 'low' ? [120, 100] : quality === 'balanced' ? [170, 140] : [220, 180]
    const g = new THREE.PlaneGeometry(1, 1, sx, sz)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2 // -1..1
      const v = 0.5 - pos.getZ(i) // 0 near .. 1 far   (rotateX maps +y to -z)
      pos.setX(i, Math.sign(u) * Math.pow(Math.abs(u), 1.7) * 700)
      pos.setZ(i, 16 - 1500 * v * v)
    }
    g.computeBoundingSphere()
    return g
  }, [quality])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...skyUniforms(sunDir),
          uTime: { value: 0 },
          uSwash: { value: 0 },
          uDeep: { value: new THREE.Color('#0a1838') },
          uShallow: { value: new THREE.Color('#5a8a8a') },
          uFoam: { value: new THREE.Color('#ffe6d6') },
          uMusic: { value: 0 },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uSwash;
          varying vec3 vWorld; varying vec3 vNormal; varying float vDepth; varying float vBreak;
          float shoreZ(float x) { return -2.0 + 1.2 * sin(x * 0.09) + 0.0012 * x * x; }
          float sandY(float x, float z) { return ${SLOPE.toFixed(4)} * (z - shoreZ(x)); }
          void addWave(vec2 p, vec2 dir, float len, float amp, inout float h, inout vec2 grad) {
            float k = 6.2831853 / len;
            float w = sqrt(9.8 * k);
            float ph = dot(dir, p) * k - uTime * w;
            h += amp * sin(ph);
            grad += amp * k * cos(ph) * dir;
          }
          void main() {
            vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
            float rest = -sandY(p.x, p.z);              // still-water depth here
            float att = mix(0.25, 1.0, smoothstep(0.0, 2.5, rest));
            float h = 0.0; vec2 grad = vec2(0.0);
            addWave(p.xz, normalize(vec2(0.12, 1.0)), 15.0, 0.16, h, grad);
            addWave(p.xz, normalize(vec2(-0.4, 1.0)), 8.5, 0.08, h, grad);
            addWave(p.xz, normalize(vec2(0.55, 1.0)), 5.2, 0.045, h, grad);
            h *= att; grad *= att;
            // a rolling breaker that builds in the shallows
            float near = smoothstep(4.5, 0.6, rest) * smoothstep(-0.2, 0.4, rest);
            float bp = (p.z - shoreZ(p.x)) * 0.85 - uTime * 1.05;
            float crest = pow(max(sin(bp), 0.0), 3.0);
            h += crest * near * 0.09;
            vBreak = crest * near;
            p.y = h + uSwash;
            vDepth = p.y - sandY(p.x, p.z);
            vWorld = p;
            vNormal = normalize(vec3(-grad.x, 1.0, -grad.y));
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${SKY_GLSL}
          uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uMusic;
          varying vec3 vWorld; varying vec3 vNormal; varying float vDepth; varying float vBreak;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
          }
          void main() {
            vec3 toCam = cameraPosition - vWorld;
            float dist = length(toCam);
            vec3 V = toCam / dist;
            // fine ripples, fading with distance so the far sea stays calm instead of shimmering
            vec2 q = vWorld.xz;
            float fade = 1.0 / (1.0 + dist * 0.025);
            vec2 rip = vec2(
              sin(q.x * 2.1 + q.y * 0.7 + uTime * 1.6) + sin(q.y * 3.3 - uTime * 2.1 + q.x * 1.1) * 0.6 + sin(q.x * 7.7 - q.y * 5.1 + uTime * 3.4) * 0.3,
              cos(q.y * 2.6 + uTime * 1.8) + sin(q.x * 4.1 + q.y * 2.3 - uTime * 2.6) * 0.6 + cos(q.y * 8.3 + q.x * 3.7 - uTime * 3.9) * 0.3
            );
            vec3 N = normalize(vNormal + vec3(rip.x, 0.0, rip.y) * 0.07 * fade + vec3(rip.y, 0.0, -rip.x) * 0.012);
            float NdV = max(dot(N, V), 0.0);
            float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
            vec3 R = reflect(-V, N);
            R.y = abs(R.y);
            vec3 refl = skyColor(R, 0.0);
            float sd = max(dot(R, uSunDir), 0.0);
            float glitter = pow(sd, 1100.0) * 60.0 + pow(sd, 120.0) * 1.6 + pow(sd, 18.0) * 0.15;
            vec3 body = uDeep + uSun * 0.04 + uGlow * 0.03;
            vec3 col = mix(body, refl, F);
            col += uSun * glitter * (1.0 + uMusic * 0.6);
            // shallows let the sand show through
            float shallowK = 1.0 - smoothstep(0.0, 0.9, vDepth);
            col = mix(col, mix(uShallow, refl, 0.35), shallowK * 0.7);
            // foam: the lacy edge where water meets sand, and the breaker crests
            float n = noise(q * 3.0 + vec2(0.0, uTime * 0.4)) * 0.6 + noise(q * 9.0 - uTime * 0.3) * 0.4;
            float edge = 1.0 - smoothstep(0.0, 0.07 + n * 0.08, vDepth);
            float crest = smoothstep(0.45, 0.95, vBreak + n * 0.25);
            float foam = clamp(edge * 0.9 + crest * 0.75, 0.0, 1.0) * smoothstep(0.25, 0.55, n + 0.1);
            col = mix(col, uFoam * (0.55 + 0.45 * dot(uSunDir, vec3(0.0, 0.0, -1.0))), foam * 0.85);
            // aerial haze toward the horizon
            float haze = smoothstep(60.0, 1450.0, dist);
            col = mix(col, uHorizon * 0.62 + uGlow * 0.08, haze * 0.85);
            gl_FragColor = vec4(col, 1.0);
          }`,
        fog: false,
      }),
    [sunDir],
  )
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    mat.uniforms.uTime.value = t
    mat.uniforms.uSwash.value = 0.055 * Math.sin(t * 0.42) + 0.03 * Math.sin(t * 0.71 + 1.3)
    mat.uniforms.uMusic.value = levels.level
  })
  return <mesh geometry={geo} material={mat} frustumCulled={false} />
}

/* ---------- the beach ---------- */
function Sand({ quality }) {
  const geo = useMemo(() => {
    const [sx, sz] = quality === 'low' ? [120, 50] : [200, 80]
    const g = new THREE.PlaneGeometry(1, 1, sx, sz)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const wet = new THREE.Color('#7a5a48')
    const damp = new THREE.Color('#b48c6c')
    const dry = new THREE.Color('#e4bd94')
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2
      const v = pos.getZ(i) + 0.5 // 0 far (sea side) .. 1 near (behind us)
      const x = Math.sign(u) * Math.pow(Math.abs(u), 1.6) * 600
      const z = -14 + v * 70
      pos.setXYZ(i, x, Math.max(-2.5, sandY(x, z)), z)
      const inland = z - shoreZ(x)
      c.copy(wet).lerp(damp, THREE.MathUtils.smoothstep(inland, -0.5, 1.6)).lerp(dry, THREE.MathUtils.smoothstep(inland, 1.6, 4.5))
      colors.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.computeVertexNormals()
    // planar UVs in metres so the grain texture has a constant size
    const uv = g.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 1.6, pos.getZ(i) / 1.6)
    return g
  }, [quality])
  const grain = useMemo(
    () =>
      groundTexture('sand', {
        base: '#d8d0c4',
        marks: ['#ffffff', '#b8aa98', '#9c8a78', '#f0e6da', '#c9b8a2'],
        count: 16000,
        maxR: 1.4,
      }),
    [],
  )
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors map={grain} bumpMap={grain} bumpScale={0.6} roughness={0.92} />
    </mesh>
  )
}

/* ---------- palm trees ---------- */
const PALMS = [
  { x: -8, z: -1.5, h: 6.6, lean: [3.2, -2.2], seed: 1 },
  { x: 12, z: 1, h: 9, lean: [-4, -3], seed: 2 },
  { x: -13.5, z: 3.5, h: 6.4, lean: [0.6, -0.2], seed: 3 },
  { x: 17, z: 5.5, h: 8, lean: [-0.8, 0.3], seed: 4 },
  { x: -26, z: 9, h: 7.2, lean: [0.4, -0.6], seed: 5 },
]

function usePalmKit() {
  const kit = useMemo(() => {
    const seg = new THREE.CylinderGeometry(0.9, 1, 1, 9, 1, true)
    seg.translate(0, 0.5, 0)
    const frond = new THREE.PlaneGeometry(1.5, 3.6, 2, 12)
    frond.translate(0, 1.8, 0)
    const pos = frond.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 3.6
      pos.setZ(i, pos.getZ(i) + t * t * 2.2 + Math.abs(pos.getX(i)) * 0.35)
      pos.setY(i, pos.getY(i) * (1 - t * t * 0.3))
    }
    frond.computeVertexNormals()
    return {
      seg,
      frond,
      nut: new THREE.SphereGeometry(0.13, 8, 6),
      barkMat: new THREE.MeshStandardMaterial({ color: '#6b5444', roughness: 0.9 }),
      frondMat: new THREE.MeshStandardMaterial({ map: frondTexture('palm'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }),
      nutMat: new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.6 }),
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

function Palm({ kit, x, z, h, lean, seed, shadows }) {
  const r = useMemo(() => rng(seed * 13), [seed])
  const data = useMemo(() => {
    const base = new THREE.Vector3(x, sandY(x, z) - 0.1, z)
    const curve = new THREE.CatmullRomCurve3([
      base,
      base.clone().add(new THREE.Vector3(lean[0] * 0.15, h * 0.35, lean[1] * 0.15)),
      base.clone().add(new THREE.Vector3(lean[0] * 0.55, h * 0.72, lean[1] * 0.55)),
      base.clone().add(new THREE.Vector3(lean[0], h, lean[1])),
    ])
    const n = 34
    const segs = []
    const up = new THREE.Vector3(0, 1, 0)
    for (let i = 0; i < n; i++) {
      const a = curve.getPoint(i / n)
      const b = curve.getPoint((i + 1) / n)
      const dir = b.clone().sub(a)
      const len = dir.length()
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize())
      const rad = THREE.MathUtils.lerp(0.24, 0.15, i / n) * (i % 2 ? 0.965 : 1)
      segs.push(new THREE.Matrix4().compose(a, q, new THREE.Vector3(rad, len * 1.04, rad)))
    }
    const top = curve.getPoint(1)
    const fronds = []
    const count = 11
    for (let i = 0; i < count; i++) {
      const yaw = (i / count) * Math.PI * 2 + r() * 0.4
      const pitch = 0.55 + r() * 0.9
      const s = 0.8 + r() * 0.35
      const e = new THREE.Euler(pitch, yaw, (r() - 0.5) * 0.4, 'YXZ')
      fronds.push({ m: new THREE.Matrix4().compose(top, new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(s, s, s)), yaw, pitch, phase: r() * 6 })
    }
    const nuts = [0, 1, 2].map((i) => top.clone().add(new THREE.Vector3(Math.cos(i * 2.1) * 0.18, -0.22, Math.sin(i * 2.1) * 0.18)))
    return { segs, fronds, top, nuts }
  }, [x, z, h, lean, r])

  const trunk = useRef()
  const crown = useRef()
  useLayoutEffect(() => {
    data.segs.forEach((m, i) => trunk.current.setMatrixAt(i, m))
    trunk.current.instanceMatrix.needsUpdate = true
    trunk.current.computeBoundingSphere()
  }, [data])
  // fronds sway in the sea breeze
  const e = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const s = useMemo(() => new THREE.Vector3(), [])
  const p = useMemo(() => new THREE.Vector3(), [])
  const m = useMemo(() => new THREE.Matrix4(), [])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const gust = 0.5 + 0.5 * Math.sin(t * 0.23 + seed)
    data.fronds.forEach((f, i) => {
      f.m.decompose(p, q, s)
      e.set(f.pitch + Math.sin(t * 1.3 + f.phase) * 0.05 * (0.5 + gust), f.yaw + Math.sin(t * 0.8 + f.phase) * 0.04, 0, 'YXZ')
      q.setFromEuler(e)
      crown.current.setMatrixAt(i, m.compose(data.top, q, s))
    })
    crown.current.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <instancedMesh ref={trunk} args={[kit.seg, kit.barkMat, data.segs.length]} castShadow={shadows} />
      <instancedMesh ref={crown} args={[kit.frond, kit.frondMat, data.fronds.length]} castShadow={shadows} frustumCulled={false} />
      {data.nuts.map((n, i) => (
        <mesh key={i} geometry={kit.nut} material={kit.nutMat} position={n} />
      ))}
    </>
  )
}

function Palms({ shadows }) {
  const kit = usePalmKit()
  return PALMS.map((p) => <Palm key={p.seed} kit={kit} {...p} shadows={shadows} />)
}

/* ---------- far away things: clouds, a headland, a boat, gulls ---------- */
function Clouds() {
  const clouds = useMemo(() => {
    const r = rng(77)
    return Array.from({ length: 12 }, (_, i) => {
      const az = (r() - 0.5) * 2.4 // around the sun
      const d = 700 + r() * 500
      const elev = 0.012 + Math.pow(r(), 1.6) * 0.16
      const high = elev > 0.07
      return {
        pos: [Math.sin(az) * d, Math.tan(elev) * d + 6, -Math.cos(az) * d],
        scale: [d * (0.25 + r() * 0.35), d * (0.035 + r() * 0.04), 1],
        color: high ? '#e7809e' : '#ff9a70',
        opacity: high ? 0.32 + r() * 0.2 : 0.5 + r() * 0.3,
        tex: streakCloudTexture(1 + (i % 3)),
      }
    })
  }, [])
  return clouds.map((c, i) => (
    <sprite key={i} position={c.pos} scale={c.scale} renderOrder={-5}>
      <spriteMaterial map={c.tex} color={c.color} transparent opacity={c.opacity} depthWrite={false} fog={false} />
    </sprite>
  ))
}

function Headland() {
  const rocks = useMemo(() => {
    const r = rng(5)
    return Array.from({ length: 9 }, () => ({
      pos: [260 + r() * 160, -8 + r() * 4, -620 - r() * 200],
      scale: [36 + r() * 50, 14 + r() * 24, 30 + r() * 30],
      rot: [r(), r() * 3, r()],
    }))
  }, [])
  const color = useMemo(() => new THREE.Color('#4a2a44').lerp(SKY.horizon, 0.3), [])
  return rocks.map((k, i) => (
    <mesh key={i} position={k.pos} scale={k.scale} rotation={k.rot}>
      <dodecahedronGeometry args={[1, 1]} />
      <meshBasicMaterial color={color} fog={false} />
    </mesh>
  ))
}

function Sailboat() {
  const ref = useRef()
  const sail = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0, 0)
    s.lineTo(0, 9)
    s.lineTo(4.2, 0.4)
    s.lineTo(0, 0)
    return new THREE.ShapeGeometry(s)
  }, [])
  useEffect(() => () => sail.dispose(), [sail])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    ref.current.position.set(-120 + ((t * 1.1) % 260), Math.sin(t * 0.6) * 0.15, -300)
    ref.current.rotation.z = Math.sin(t * 0.5) * 0.03
  })
  return (
    <group ref={ref}>
      <mesh position={[0, 0.6, 0]}>
        <boxGeometry args={[7, 1.2, 1.6]} />
        <meshBasicMaterial color="#2a1a26" fog={false} />
      </mesh>
      <mesh geometry={sail} position={[0.2, 1.2, 0]}>
        <meshBasicMaterial color="#3d2633" side={THREE.DoubleSide} fog={false} />
      </mesh>
      <mesh geometry={sail} position={[-0.2, 1.2, 0]} scale={[-0.7, 0.8, 1]}>
        <meshBasicMaterial color="#45293a" side={THREE.DoubleSide} fog={false} />
      </mesh>
    </group>
  )
}

function Gulls() {
  const flock = useRef()
  const birds = useMemo(() => {
    const r = rng(31)
    return Array.from({ length: 7 }, (_, i) => ({
      off: [i === 0 ? 0 : (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2.6, (r() - 0.5) * 1.5, Math.ceil(i / 2) * 2.2],
      phase: r() * 6,
      rate: 5.5 + r() * 2,
    }))
  }, [])
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.2, 0, 0, 0.25, 1.1, 0.05, 0.05], 3))
    return g
  }, [])
  useEffect(() => () => wing.dispose(), [wing])
  const left = useRef([])
  const right = useRef([])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const loop = 70
    const k = (t % loop) / loop
    flock.current.position.set(-110 + k * 220, 18 + Math.sin(t * 0.3) * 2, -70)
    flock.current.visible = k > 0.02 && k < 0.98
    birds.forEach((b, i) => {
      const flap = Math.sin(t * b.rate + b.phase)
      const glide = Math.sin(t * 0.4 + b.phase) > 0.4 ? 0.15 : 1
      const a = 0.15 + flap * 0.55 * glide
      left.current[i].rotation.z = Math.PI - a
      right.current[i].rotation.z = a
    })
  })
  return (
    <group ref={flock}>
      {birds.map((b, i) => (
        <group key={i} position={b.off} rotation-y={-Math.PI / 2}>
          <mesh ref={(m) => (left.current[i] = m)} geometry={wing}>
            <meshBasicMaterial color="#24161f" side={THREE.DoubleSide} fog={false} />
          </mesh>
          <mesh ref={(m) => (right.current[i] = m)} geometry={wing}>
            <meshBasicMaterial color="#24161f" side={THREE.DoubleSide} fog={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/* ---------- sunlight ---------- */
function Sunlight({ sunDir, shadows }) {
  const light = useRef()
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const l = light.current
    l.target.position.set(0, 0, 2)
    scene.add(l.target)
    return () => scene.remove(l.target)
  }, [scene])
  useFrame(() => {
    light.current.position.copy(sunDir).multiplyScalar(60).add(light.current.target.position)
  })
  return (
    <>
      <ambientLight intensity={0.18} color="#ffcfb5" />
      <hemisphereLight args={['#b38fb8', '#8a5a40', 1.15]} />
      <directionalLight
        ref={light}
        color="#ffae72"
        intensity={2.6}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-near={1}
        shadow-camera-far={140}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />
    </>
  )
}

/* ---------- sitting, breathing, looking ---------- */
function Sitter() {
  const camera = useFppCamera({ fov: 55, portraitFov: 76, near: 0.1, far: 2600 })
  const { look, update } = useFppLook({ maxYaw: 1.25, maxPitch: 0.5 })
  const eye = SEAT.y + sandY(SEAT.x, SEAT.z) + SIT_HEIGHT
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    update(dt)
    const t = state.clock.elapsedTime
    const breath = Math.sin((t * Math.PI * 2) / 5.2)
    const L = look.current
    camera.position.set(SEAT.x + Math.sin(t * 0.21) * 0.02, eye + breath * 0.012, SEAT.z + breath * 0.008)
    camera.rotation.set(0.075 + L.pitch + breath * 0.005, L.yaw + Math.sin(t * 0.07) * 0.035, Math.sin(t * 0.13) * 0.006)
  })
  return null
}

export default function BeachScene({ quality }) {
  // one shared vector: the sky, the sea and the sunlight all follow it as the sun sets
  const sunDir = useMemo(() => new THREE.Vector3(), [])
  const t0 = useRef(null)
  const setSun = (elapsed) => {
    const k = Math.min(1, elapsed / (SUN_MINUTES * 60))
    const eased = 1 - (1 - k) * (1 - k)
    const elev = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(SUN_START, SUN_END, eased))
    const az = THREE.MathUtils.degToRad(-8)
    sunDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev))
  }
  if (t0.current === null) setSun(0)
  useFrame((state) => {
    if (t0.current === null) t0.current = state.clock.elapsedTime
    setSun(state.clock.elapsedTime - t0.current)
  })
  const shadows = quality === 'high'

  return (
    <>
      <Atmosphere color="#d98a72" near={400} far={2400} clear="#1b2258" />
      <Sitter />
      <Sunlight sunDir={sunDir} shadows={shadows} />
      <Sky sunDir={sunDir} />
      <Clouds />
      <Headland />
      <Sailboat />
      <Gulls />
      <Sea sunDir={sunDir} quality={quality} />
      <Sand quality={quality} />
      <Palms shadows={shadows} />
    </>
  )
}
