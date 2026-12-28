import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levels } from '../audio/engine'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { NOISE } from './glsl'
import { layoutFor, live } from './live'

const MOON_R = 3.8

/** Paint an equirectangular lunar surface: maria, craters with lit rims, ray systems. */
function moonTexture() {
  const W = 1024
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  let s = 1234
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)

  g.fillStyle = '#cfcfcc'
  g.fillRect(0, 0, W, H)
  // highland mottling
  for (let i = 0; i < 900; i++) {
    const r = 6 + rand() * 40
    g.fillStyle = `rgba(${rand() > 0.5 ? '255,255,250' : '120,120,128'},${0.025 + rand() * 0.04})`
    g.beginPath()
    g.arc(rand() * W, rand() * H, r, 0, Math.PI * 2)
    g.fill()
  }
  // maria (dark basaltic seas), clustered on the visible hemisphere
  const maria = [
    [0.32, 0.36, 90], [0.4, 0.45, 70], [0.27, 0.52, 60], [0.46, 0.3, 55], [0.36, 0.62, 48],
    [0.52, 0.5, 40], [0.22, 0.4, 45], [0.6, 0.38, 30], [0.75, 0.55, 35], [0.85, 0.35, 25],
  ]
  for (const [x, y, r] of maria) {
    for (let k = 0; k < 14; k++) {
      const rr = r * (0.4 + rand() * 0.7)
      const cx = x * W + (rand() - 0.5) * r * 1.4
      const cy = y * H + (rand() - 0.5) * r * 1.1
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, rr)
      grd.addColorStop(0, 'rgba(78,80,92,0.24)')
      grd.addColorStop(1, 'rgba(78,80,92,0)')
      g.fillStyle = grd
      g.beginPath()
      g.arc(cx, cy, rr, 0, Math.PI * 2)
      g.fill()
    }
  }
  // craters with lit upper-left rims and shadowed lower-right walls
  const crater = (x, y, r) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, 'rgba(95,95,105,0.16)')
    grd.addColorStop(0.75, 'rgba(110,110,118,0.1)')
    grd.addColorStop(1, 'rgba(110,110,118,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = Math.max(0.8, r * 0.16)
    g.strokeStyle = 'rgba(255,255,248,0.16)'
    g.beginPath()
    g.arc(x, y, r * 0.92, Math.PI * 0.05, Math.PI * 1.05, false)
    g.stroke()
    g.strokeStyle = 'rgba(40,40,52,0.14)'
    g.beginPath()
    g.arc(x, y, r * 0.85, Math.PI * 1.1, Math.PI * 2.0, false)
    g.stroke()
  }
  for (let i = 0; i < 340; i++) {
    const r = Math.pow(rand(), 3.2) * 26 + 1.5
    crater(rand() * W, 30 + rand() * (H - 60), r)
  }
  // bright ray craters (like Tycho)
  for (const [x, y] of [[0.36, 0.78], [0.22, 0.3], [0.58, 0.22]]) {
    const cx = x * W
    const cy = y * H
    for (let k = 0; k < 26; k++) {
      const a = rand() * Math.PI * 2
      const len = 40 + rand() * 120
      g.strokeStyle = `rgba(255,255,250,${0.04 + rand() * 0.06})`
      g.lineWidth = 1 + rand() * 2.5
      g.beginPath()
      g.moveTo(cx, cy)
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.6)
      g.stroke()
    }
    crater(cx, cy, 7)
  }
  // grain
  const img = g.getImageData(0, 0, W, H)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 16
    img.data[i] += n
    img.data[i + 1] += n
    img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const moonVert = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`

const moonFrag = /* glsl */ `
uniform sampler2D uMap; uniform float uGlow; uniform vec3 uTint;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vec3 tex = texture2D(uMap, vUv).rgb;
  vec3 n = normalize(vN);
  float ndv = max(dot(n, normalize(vV)), 0.0);
  float limb = 0.5 + 0.5 * pow(ndv, 0.55);
  float lit = smoothstep(-0.45, 0.55, dot(n, normalize(vec3(-0.5, 0.35, 0.8))));
  vec3 col = tex * uTint * limb * mix(0.18, 1.0, lit) * uGlow;
  col += uTint * pow(1.0 - ndv, 3.0) * 0.5 * uGlow;
  gl_FragColor = vec4(col, 1.0);
}`

const haloFrag = /* glsl */ `
uniform float uIntensity, uTime; uniform vec3 uColor;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float a = atan(p.y, p.x);
  float glow = exp(-r * r * 7.0) * 0.55 + exp(-r * 3.2) * 0.3;
  // slow rotating light rays
  float rays = vnoise(vec2(a * 6.0 + uTime * 0.03, uTime * 0.05)) * vnoise(vec2(a * 15.0 - uTime * 0.02, 3.1));
  rays = pow(rays, 1.6) * exp(-r * 2.2) * 0.55 * smoothstep(0.12, 0.3, r);
  float v = (glow + rays) * uIntensity * smoothstep(1.0, 0.75, r);
  gl_FragColor = vec4(uColor * v, v);
}`

const beamVert = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`

const beamFrag = /* glsl */ `
uniform float uIntensity, uTime; uniform vec3 uColor;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${NOISE}
void main(){
  float facing = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
  float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
  float streak = 0.55 + 0.45 * vnoise(vec2(vUv.x * 28.0, vUv.y * 2.0 - uTime * 0.08));
  float v = facing * along * streak * uIntensity;
  gl_FragColor = vec4(uColor * v, v);
}`

const MOONLIGHT = new THREE.Color('#dfe6ff')

export default function Moon() {
  const aspect = useThree((s) => s.size.width / s.size.height)
  const moonPos = useMemo(() => layoutFor(aspect).moonPos, [aspect])
  const tex = useMemo(() => moonTexture(), [])
  useEffect(() => () => tex.dispose(), [tex])

  const meshRef = useRef()
  const haloRef = useRef()
  const beamRef = useRef()
  const hovered = useRef(false)
  const pulseAt = useApp((s) => s.moonPulseAt)

  const moonU = useMemo(() => ({ uMap: { value: tex }, uGlow: { value: 1.6 }, uTint: { value: new THREE.Color('#f1f2ff') } }), [tex])
  const haloU = useMemo(() => ({ uIntensity: { value: 1 }, uTime: { value: 0 }, uColor: { value: new THREE.Color('#c8d4ff') } }), [])
  const beamU = useMemo(() => ({ uIntensity: { value: 0.05 }, uTime: { value: 0 }, uColor: { value: new THREE.Color('#c8d4ff') } }), [])

  // beam: an open cone from the moon toward the rose
  const beam = useMemo(() => {
    const to = new THREE.Vector3(0, -0.5, 0)
    const len = moonPos.distanceTo(to)
    // cylinder +Y end (uv.y = 1) points at the rose, −Y end (uv.y = 0) sits at the moon
    const geo = new THREE.CylinderGeometry(3.2, MOON_R * 0.9, len, 40, 1, true)
    const mid = moonPos.clone().add(to).multiplyScalar(0.5)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(moonPos).normalize())
    return { geo, mid, q }
  }, [moonPos])
  useEffect(() => () => beam.geo.dispose(), [beam])

  useEffect(() => {
    live.moonPos.copy(moonPos)
  }, [moonPos])

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    const age = pulseAt ? (performance.now() - pulseAt) / 1000 : 99
    const pulse = Math.exp(-age * 1.1) * (age > 0 ? 1 : 0)
    const galleryOpen = useApp.getState().gallery.open
    const target = 1 + pulse * 1.4 + levels.mid * 0.14 + (hovered.current ? 0.22 : 0) + (galleryOpen ? 0.18 : 0)
    // slow easing: music makes the moon breathe instead of flicker
    live.moonGlow = THREE.MathUtils.damp(live.moonGlow, target, pulse > 0.05 ? 4 : 1.4, dt)

    moonU.uGlow.value = 1.55 * live.moonGlow
    meshRef.current.rotation.y += dt * 0.012
    haloU.uTime.value = t
    haloU.uIntensity.value = 0.85 * live.moonGlow
    haloU.uColor.value.copy(MOONLIGHT).lerp(live.glow, 0.18)
    haloRef.current.quaternion.copy(state.camera.quaternion)
    haloRef.current.scale.setScalar(MOON_R * 7 * (1 + pulse * 0.25))
    beamU.uTime.value = t
    beamU.uIntensity.value = THREE.MathUtils.damp(beamU.uIntensity.value, 0.02 + pulse * 0.14 + (galleryOpen ? 0.025 : 0), 3, dt)
    beamU.uColor.value.copy(MOONLIGHT).lerp(live.glow, 0.25)
  })

  const onClick = (e) => {
    if (e.delta > 8) return
    e.stopPropagation()
    const app = useApp.getState()
    app.pulseMoon()
    if (app.settings.message.onMoon && app.settings.message.text.trim()) app.showMessage()
    if (app.gallery.open) {
      app.closeGallery()
      return
    }
    const hasPhotos = useLibrary.getState().photos.length > 0
    setTimeout(() => {
      if (hasPhotos) useApp.getState().openGallery()
      else useApp.getState().setEmptyMemories(true)
    }, 650)
  }

  return (
    <group>
      <mesh
        ref={meshRef}
        position={moonPos}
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
        <sphereGeometry args={[MOON_R, 64, 48]} />
        <shaderMaterial vertexShader={moonVert} fragmentShader={moonFrag} uniforms={moonU} />
      </mesh>
      {/* halo sits just behind the moon so the disc stays crisp; halo and beam are on
          layer 1 so the lake mirrors only the disc (the water draws its own moon path) */}
      <mesh ref={haloRef} position={moonPos.clone().multiplyScalar(1.02)} renderOrder={-4} layers={1}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          vertexShader={`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`}
          fragmentShader={haloFrag}
          uniforms={haloU}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh ref={beamRef} geometry={beam.geo} position={beam.mid} quaternion={beam.q} renderOrder={3} layers={1}>
        <shaderMaterial
          vertexShader={beamVert}
          fragmentShader={beamFrag}
          uniforms={beamU}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}
