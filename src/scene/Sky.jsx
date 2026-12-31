import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { NOISE, noiseUniform } from './glsl'
import { live } from './live'

const skyVert = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  // drawn far away around whichever camera renders it (the lake's mirror camera
  // too), so the sky is never cut off by the water plane
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + vDir * 1500.0, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999); // never far-clipped (the lake's mirror camera tilts its far plane)
}`

const skyFrag = /* glsl */ `
uniform vec3 uZenith, uMid, uHorizon, uAccent, uMoodSky, uMoonDir;
uniform float uTime, uMoonGlow;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  // below the horizon the dome shows the sky as the lake would mirror it, so the
  // far water (past the camera's far plane) runs into it without a seam
  float below = step(d.y, 0.0);
  d.y = abs(d.y);
  float h = d.y;
  vec3 col = mix(uHorizon, uMid, smoothstep(-0.03, 0.3, h));
  col = mix(col, uZenith, smoothstep(0.3, 0.95, h));

  // drifting nebula veils
  float n = fbm3lite(d * 2.3 + vec3(uTime * 0.004, 0.0, 0.0));
  float n2 = vnoise3(d * 5.5 - vec3(0.0, uTime * 0.003, 0.0)) * 0.6 + vnoise3(d * 11.0) * 0.4;
  vec3 neb = mix(uAccent, uMoodSky * 2.5, n2) * pow(n, 2.8) * 0.16 * smoothstep(-0.05, 0.4, h);

  // faint milky band
  vec3 bandN = normalize(vec3(0.38, 0.42, 0.82));
  float band = exp(-pow(dot(d, bandN) / 0.2, 2.0)) * smoothstep(0.0, 0.35, h);
  col += neb + band * (0.03 + 0.11 * n2 * n) * vec3(0.75, 0.78, 1.0);

  // moonlight scattered across the sky
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.55, 0.62, 0.85) * (pow(md, 80.0) * 0.6 + pow(md, 10.0) * 0.1 + pow(md, 3.0) * 0.03) * uMoonGlow;

  col *= 1.0 - below * 0.12;
  col += (hash12(gl_FragCoord.xy + uTime) - 0.5) / 255.0; // dither against banding
  gl_FragColor = vec4(col, 1.0);
}`

const starVert = /* glsl */ `
attribute float aSize; attribute float aPhase; attribute vec3 aColor;
uniform float uTime, uPixelRatio;
varying vec3 vColor; varying float vTw; varying float vBig;
void main(){
  vec3 dir = normalize(position);
  float tw = 0.6 + 0.4 * sin(uTime * (0.6 + fract(aPhase * 7.3) * 2.4) + aPhase * 40.0);
  tw *= 0.85 + 0.15 * sin(uTime * 7.0 + aPhase * 91.0);
  vTw = tw * smoothstep(-0.02, 0.18, dir.y);
  vColor = aColor;
  vBig = step(3.6, aSize);
  vec4 mv = viewMatrix * vec4(cameraPosition + mat3(modelMatrix) * position * 15.0, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999); // never far-clipped (the lake's mirror camera tilts its far plane)
  gl_PointSize = aSize * uPixelRatio * (vBig > 0.5 ? 3.2 : 2.0);
}`

const starFrag = /* glsl */ `
varying vec3 vColor; varying float vTw; varying float vBig;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float core = exp(-d * d * (vBig > 0.5 ? 160.0 : 60.0));
  float halo = exp(-d * d * 14.0) * 0.25;
  float spike = vBig * (max(0.0, 1.0 - abs(p.x) * 40.0) + max(0.0, 1.0 - abs(p.y) * 40.0)) * (1.0 - smoothstep(0.0, 0.5, d)) * 0.5;
  float a = (core + halo + spike) * vTw;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * a * (vBig > 0.5 ? 3.0 : 2.0), a);
}`

function makeStars(count) {
  const pos = new Float32Array(count * 3)
  const size = new Float32Array(count)
  const phase = new Float32Array(count)
  const color = new Float32Array(count * 3)
  const palette = [new THREE.Color('#ffffff'), new THREE.Color('#cfdcff'), new THREE.Color('#ffe6c4'), new THREE.Color('#ffd0e0')]
  for (let i = 0; i < count; i++) {
    // bias toward the upper sky
    const y = Math.pow(Math.random(), 0.8) * 1.05 - 0.05
    const th = Math.random() * Math.PI * 2
    const r = Math.sqrt(1 - y * y)
    pos.set([Math.cos(th) * r * 88, y * 88, Math.sin(th) * r * 88], i * 3)
    const big = Math.random() < 0.035
    size[i] = big ? 3.8 + Math.random() * 2.5 : 0.7 + Math.pow(Math.random(), 3) * 2.6
    phase[i] = Math.random()
    const c = palette[Math.floor(Math.random() * palette.length)]
    color.set([c.r, c.g, c.b], i * 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
  g.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  return g
}

export function SkyDome() {
  const ref = useRef()
  const camera = useThree((s) => s.camera)
  const uniforms = useMemo(
    () => ({
      uNoise: noiseUniform,
      uZenith: { value: live.zenith },
      uMid: { value: live.mid },
      uHorizon: { value: live.horizon },
      uAccent: { value: live.accent },
      uMoodSky: { value: live.moodSky },
      uMoonDir: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uMoonGlow: { value: 1 },
    }),
    [],
  )
  useFrame((s) => {
    ref.current.position.copy(camera.position)
    uniforms.uTime.value = s.clock.elapsedTime
    uniforms.uMoonDir.value.copy(live.moonPos).sub(camera.position).normalize()
    uniforms.uMoonGlow.value = live.moonGlow
  })
  return (
    <mesh ref={ref} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[95, 48, 32]} />
      <shaderMaterial
        vertexShader={skyVert}
        fragmentShader={skyFrag}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  )
}

export function Stars({ count = 2600 }) {
  const ref = useRef()
  const camera = useThree((s) => s.camera)
  const dpr = useThree((s) => s.viewport.dpr)
  const geo = useMemo(() => makeStars(count), [count])
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 } }), [])
  useFrame((s) => {
    ref.current.position.copy(camera.position)
    ref.current.rotation.y = s.clock.elapsedTime * 0.0035
    uniforms.uTime.value = s.clock.elapsedTime
    uniforms.uPixelRatio.value = dpr
  })
  return (
    <points ref={ref} geometry={geo} frustumCulled={false} renderOrder={-9}>
      <shaderMaterial
        vertexShader={starVert}
        fragmentShader={starFrag}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

const cloudVert = /* glsl */ `
varying vec2 vUv; varying vec3 vWorld;
void main(){
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999); // never far-clipped (the lake's mirror camera tilts its far plane)
}`

const cloudFrag = /* glsl */ `
uniform float uTime, uOpacity, uScale, uSpeed, uSeed, uThreshold;
uniform vec3 uMoonPos, uTint, uLight;
varying vec2 vUv; varying vec3 vWorld;
${NOISE}
void main(){
  // edges first: most of each plane is faded out, and those pixels need no noise at all
  float mask = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  // the planes reach below the horizon: keep clouds above it, as seen from the eye
  mask *= smoothstep(0.005, 0.05, normalize(vWorld - cameraPosition).y);
  if (mask < 0.004) discard;
  vec2 p = vUv * vec2(uScale * 3.2, uScale) + vec2(uTime * uSpeed + uSeed, uSeed * 0.3);
  float warp = vnoise(p * 0.55 + vec2(uTime * 0.006, 0.0)) * 0.6 + vnoise(p * 1.1) * 0.3;
  float n = fbm(p + warp * 1.3);
  float a = smoothstep(uThreshold, uThreshold + 0.35, n);
  a *= mask;
  float lit = exp(-distance(vWorld.xy, uMoonPos.xy) * 0.055);
  vec3 col = mix(uTint, uLight, 0.08 + lit * 0.7) * (0.22 + n * 0.38);
  // silver lining on thin edges near the moon
  float rim = smoothstep(uThreshold, uThreshold + 0.12, n) * (1.0 - smoothstep(uThreshold + 0.12, uThreshold + 0.35, n));
  col += uLight * rim * lit * 0.9;
  gl_FragColor = vec4(col, a * uOpacity);
}`

function CloudLayer({ position, size, scale, speed, opacity, seed, threshold = 0.48 }) {
  const uniforms = useMemo(
    () => ({
      uNoise: noiseUniform,
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uScale: { value: scale },
      uSpeed: { value: speed },
      uSeed: { value: seed },
      uThreshold: { value: threshold },
      uMoonPos: { value: live.moonPos },
      uTint: { value: live.mid },
      uLight: { value: new THREE.Color('#c6d0ff') },
    }),
    [opacity, scale, speed, seed, threshold],
  )
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime * live.intensity
  })
  return (
    <mesh position={position} renderOrder={-5}>
      <planeGeometry args={size} />
      <shaderMaterial vertexShader={cloudVert} fragmentShader={cloudFrag} uniforms={uniforms} transparent depthWrite={false} />
    </mesh>
  )
}

// Low mist over the water, a cheap stand-in for volumetric light: it gets thicker
// the flatter you look through it, and it lights up toward the moon (moonlight
// scatters forward through fine droplets).
const mistFrag = /* glsl */ `
uniform float uTime, uOpacity, uMoonGlow; uniform vec3 uColor, uMoonCol, uMoonPos;
varying vec2 vUv; varying vec3 vWorld;
${NOISE}
void main(){
  vec2 p = vWorld.xz * 0.12 + vec2(uTime * 0.02, uTime * 0.008);
  float n = fbm(p + vnoise(p * 0.7 - uTime * 0.01));
  float r = length(vUv - 0.5) * 2.0;
  vec3 V = normalize(vWorld - cameraPosition);
  float thick = min(1.0 / max(abs(V.y), 0.06), 7.0) / 3.0;
  float a = smoothstep(0.32, 0.8, n) * smoothstep(1.0, 0.3, r) * uOpacity * thick;
  float toMoon = max(dot(V, normalize(uMoonPos - vWorld)), 0.0);
  float scatter = pow(toMoon, 8.0) * 1.4 + pow(toMoon, 2.0) * 0.25;
  vec3 col = uColor * (0.6 + n * 0.6) + uMoonCol * scatter * uMoonGlow * (0.5 + n);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.6));
}`

function Mist({ y, opacity, z = -4, size = [60, 50] }) {
  const uniforms = useMemo(
    () => ({
      uNoise: noiseUniform,
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uMoonGlow: { value: 1 },
      uColor: { value: new THREE.Color('#8f98c8') },
      uMoonCol: { value: new THREE.Color('#9aa6d8') },
      uMoonPos: { value: live.moonPos },
    }),
    [opacity],
  )
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime * live.intensity
    uniforms.uMoonGlow.value = live.moonGlow
    // haze colour: the horizon, so mist lightens what lies behind it instead of greying it
    uniforms.uColor.value.copy(live.horizon).lerp(live.particle, 0.12).multiplyScalar(0.9)
  })
  return (
    // layer 1: left out of the lake's mirror (it lies on the water, see Ground)
    <mesh position={[0, y, z]} rotation-x={-Math.PI / 2} renderOrder={2} layers={1}>
      <planeGeometry args={size} />
      <shaderMaterial vertexShader={cloudVert} fragmentShader={mistFrag} uniforms={uniforms} transparent depthWrite={false} />
    </mesh>
  )
}

export function Clouds({ quality }) {
  return (
    <group>
      <CloudLayer position={[0, 20, -78]} size={[220, 60]} scale={1.6} speed={0.006} opacity={0.55} seed={1.3} threshold={0.56} />
      <CloudLayer position={[-10, 9, -62]} size={[160, 34]} scale={1.3} speed={0.009} opacity={0.45} seed={7.1} threshold={0.58} />
      {/* a thin veil that drifts in front of the moon */}
      <CloudLayer position={[6, 12, -30]} size={[110, 28]} scale={1.1} speed={0.012} opacity={0.35} seed={3.7} threshold={0.6} />
      {quality !== 'low' && (
        <>
          <Mist y={-3.15} opacity={0.12} />
          <Mist y={-2.75} opacity={0.07} />
          {/* a far bank toward the horizon, where the moonlight catches it */}
          <Mist y={-2.9} opacity={0.05} z={-34} size={[150, 50]} />
        </>
      )}
    </group>
  )
}
