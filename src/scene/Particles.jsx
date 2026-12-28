import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../audio/engine'
import { useApp } from '../store/useApp'
import { live } from './live'

const vert = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime, uFlow, uSize, uLevel, uBurstAge, uBurstStrength, uPixelRatio, uRise, uWander;
uniform vec3 uBox, uCenter, uBurstOrigin, uColorA, uColorB;
varying float vAlpha; varying vec3 vColor;
void main(){
  vec3 p = position;
  p.y = mod(p.y + uFlow * uRise * (0.4 + aSeed.x) + uBox.y, uBox.y * 2.0) - uBox.y;
  p.x += sin(uFlow * 0.3 * (0.5 + aSeed.y) + aSeed.z * 6.2831) * uWander;
  p.z += cos(uFlow * 0.25 * (0.5 + aSeed.x) + aSeed.y * 6.2831) * uWander;
  p += uCenter;
  vec3 d = p - uBurstOrigin;
  float dist = length(d);
  float impulse = exp(-uBurstAge * 1.6) * smoothstep(0.0, 0.06, uBurstAge) * uBurstStrength;
  p += (d / max(dist, 0.001)) * impulse * 2.6 / (1.0 + dist * 0.3);
  p.y += impulse * 0.6 * aSeed.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = uSize * (0.35 + aSeed.z * 0.95) * (1.0 + uLevel * 1.4 + impulse * 0.8);
  gl_PointSize = min(size * uPixelRatio * (9.0 / max(0.5, -mv.z)), 22.0 * uPixelRatio);
  float tw = 0.5 + 0.5 * sin(uTime * (0.8 + aSeed.x * 2.2) + aSeed.y * 40.0);
  vAlpha = tw * (0.35 + uLevel * 0.9 + impulse * 0.8) * smoothstep(42.0, 8.0, -mv.z) * smoothstep(2.2, 4.5, -mv.z);
  vColor = mix(uColorA, uColorB, step(0.72, aSeed.x));
}`

const frag = /* glsl */ `
varying float vAlpha; varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = exp(-d * d * 16.0) * vAlpha;
  float core = smoothstep(0.14, 0.0, d) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * (a * 1.4 + core * 1.6), a);
}`

const GOLD = new THREE.Color('#ffd79a')

function Field({ count, box, center, size, rise, wander, colorA, colorB, burstGain = 1 }) {
  const dpr = useThree((s) => s.viewport.dpr)
  const burst = useApp((s) => s.burst)
  const flow = useRef(0)
  const geo = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const seed = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos.set([(Math.random() * 2 - 1) * box[0], (Math.random() * 2 - 1) * box[1], (Math.random() * 2 - 1) * box[2]], i * 3)
      seed.set([Math.random(), Math.random(), Math.random()], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...center), Math.hypot(...box) + 4)
    return g
  }, [count, box, center])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFlow: { value: 0 },
      uSize: { value: size },
      uLevel: { value: 0 },
      uBurstAge: { value: 99 },
      uBurstStrength: { value: 0 },
      uPixelRatio: { value: 1 },
      uRise: { value: rise },
      uWander: { value: wander },
      uBox: { value: new THREE.Vector3(...box) },
      uCenter: { value: new THREE.Vector3(...center) },
      uBurstOrigin: { value: new THREE.Vector3() },
      uColorA: { value: colorA },
      uColorB: { value: colorB },
    }),
    [size, rise, wander, box, center, colorA, colorB],
  )

  useFrame((s, dt) => {
    flow.current += dt * live.intensity
    uniforms.uTime.value = s.clock.elapsedTime
    uniforms.uFlow.value = flow.current
    uniforms.uPixelRatio.value = dpr
    uniforms.uLevel.value = THREE.MathUtils.damp(uniforms.uLevel.value, levels.level * 0.9 * live.intensity, 2.5, dt)
    if (burst.at) {
      uniforms.uBurstAge.value = (performance.now() - burst.at) / 1000
      if (burst.from === 'moon') {
        // a wave rolling in from the moon's direction
        uniforms.uBurstOrigin.value.copy(live.moonPos).normalize().multiplyScalar(9)
        uniforms.uBurstStrength.value = 1.3 * burstGain
      } else {
        uniforms.uBurstOrigin.value.set(0, 0.35, 0)
        uniforms.uBurstStrength.value = 1.1 * burstGain
      }
    }
  })

  return (
    <points geometry={geo} renderOrder={6}>
      <shaderMaterial
        vertexShader={vert}
        fragmentShader={frag}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

const DUST_BOX = [13, 6, 9.5]
const DUST_CENTER = [0, 0.5, -5.5]
const FLY_BOX = [2.8, 2.2, 2.8]
const FLY_CENTER = [0, 0.1, 0]

export function Particles({ quality }) {
  const n = quality === 'high' ? 1400 : quality === 'balanced' ? 900 : 450
  return (
    <group>
      <Field count={n} box={DUST_BOX} center={DUST_CENTER} size={1.1} rise={0.12} wander={0.7} colorA={live.particle} colorB={GOLD} />
      {/* fireflies close around the rose */}
      <Field
        count={quality === 'low' ? 70 : 150}
        box={FLY_BOX}
        center={FLY_CENTER}
        size={1.7}
        rise={0.05}
        wander={0.45}
        colorA={live.glow}
        colorB={GOLD}
        burstGain={1.4}
      />
    </group>
  )
}

/** Silver sparks pouring from the moon down to the rose when memories are summoned. */
const streamVert = /* glsl */ `
attribute vec4 aSeed;
uniform float uAge, uPixelRatio; uniform vec3 uFrom, uTo, uCtrl;
varying float vA; varying float vS;
void main(){
  float s = fract(aSeed.x + uAge * (0.35 + aSeed.y * 0.3));
  vec3 a = mix(uFrom, uCtrl, s), b = mix(uCtrl, uTo, s);
  vec3 p = mix(a, b, s);
  float spread = sin(s * 3.14159) * 1.6 + 0.3;
  p += vec3(cos(aSeed.z * 6.28 + uAge), sin(aSeed.w * 6.28 + uAge * 0.7), sin(aSeed.z * 12.0)) * spread * aSeed.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.0 + aSeed.w * 2.0) * uPixelRatio * (14.0 / max(1.0, -mv.z));
  float life = smoothstep(0.0, 0.4, uAge) * (1.0 - smoothstep(2.6, 4.2, uAge));
  vA = life * smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.85, 1.0, s));
  vS = s;
}`
const streamFrag = /* glsl */ `
uniform vec3 uColorA, uColorB;
varying float vA; varying float vS;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = exp(-d * d * 18.0) * vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uColorA, uColorB, vS) * a * 2.2, a);
}`

export function MoonStream() {
  const dpr = useThree((s) => s.viewport.dpr)
  const pulseAt = useApp((s) => s.moonPulseAt)
  const ref = useRef()
  const geo = useMemo(() => {
    const N = 600
    const seed = new Float32Array(N * 4)
    for (let i = 0; i < N * 4; i++) seed[i] = Math.random()
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
    return g
  }, [])
  const uniforms = useMemo(
    () => ({
      uAge: { value: 99 },
      uPixelRatio: { value: 1 },
      uFrom: { value: new THREE.Vector3() },
      uTo: { value: new THREE.Vector3(0, 0.3, 0) },
      uCtrl: { value: new THREE.Vector3() },
      uColorA: { value: new THREE.Color('#e6ecff') },
      uColorB: { value: live.glow },
    }),
    [],
  )
  useFrame(() => {
    const age = pulseAt ? (performance.now() - pulseAt) / 1000 : 99
    ref.current.visible = age < 4.5
    uniforms.uAge.value = age
    uniforms.uPixelRatio.value = dpr
    uniforms.uFrom.value.copy(live.moonPos)
    uniforms.uCtrl.value.copy(live.moonPos).multiplyScalar(0.45).add({ x: 0, y: 6, z: 0 })
  })
  return (
    <points ref={ref} geometry={geo} frustumCulled={false} visible={false} renderOrder={7}>
      <shaderMaterial
        vertexShader={streamVert}
        fragmentShader={streamFrag}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}
