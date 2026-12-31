import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { NOISE, noiseUniform } from './glsl'
import { live } from './live'

// The lake: a real planar mirror (the scene drawn again from below the water),
// broken up by ripples from a normal map made in code, mixed by viewing angle
// (dark water underfoot, a mirror toward the horizon) and lit by a glittering
// moon path. On the low tier the mirror pass is skipped and the water reflects
// the sky colours instead.

/** A tileable ripple normal map: every wave has a whole number of cycles across the tile. */
function rippleTexture(size = 256) {
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const waves = []
  for (let i = 0; i < 36; i++) {
    let kx, ky
    do {
      kx = Math.round((rnd() * 2 - 1) * 14)
      ky = Math.round((rnd() * 2 - 1) * 10)
    } while (kx * kx + ky * ky < 5)
    const k = Math.hypot(kx, ky)
    waves.push([kx * Math.PI * 2, ky * Math.PI * 2, 1 / Math.pow(k, 1.7), rnd() * Math.PI * 2])
  }
  const slope = new Float32Array(size * size * 2)
  let max = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      let dx = 0
      let dy = 0
      for (const [kx, ky, a, p] of waves) {
        const c = Math.cos(kx * u + ky * v + p) * a
        dx += c * kx
        dy += c * ky
      }
      const i = (y * size + x) * 2
      slope[i] = dx
      slope[i + 1] = dy
      max = Math.max(max, Math.abs(dx), Math.abs(dy))
    }
  }
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round((slope[i * 2] / max) * 127.5 + 127.5)
    data[i * 4 + 1] = Math.round((slope[i * 2 + 1] / max) * 127.5 + 127.5)
    data[i * 4 + 2] = 255
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const vert = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUvR; varying vec3 vWorld;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vUvR = textureMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const frag = /* glsl */ `
uniform sampler2D tDiffuse, uRipples;
uniform vec3 color;
uniform float uTime, uMoonGlow, uFogNear, uFogFar;
uniform vec3 uMoonPos, uMoonCol, uDeep, uFogColor, uHorizon, uMid, uZenith;
varying vec4 vUvR; varying vec3 vWorld;
${NOISE}

vec2 ripple(vec2 p, float s, vec2 flow){ return texture2D(uRipples, p * s + flow * uTime).xy * 2.0 - 1.0; }

void main(){
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;

  // three layers of ripples drifting different ways; slow gusts make some patches calmer
  vec2 p = vWorld.xz;
  vec2 s = ripple(p, 0.045, vec2(0.006, 0.0035)) * 0.55
         + ripple(p, 0.11, vec2(-0.009, 0.006)) * 0.35
         + ripple(p, 0.29, vec2(0.012, -0.015)) * 0.22 * (1.0 - smoothstep(6.0, 22.0, dist));
  float gust = 0.55 + 0.75 * vnoise(p * 0.035 + vec2(uTime * 0.02, -uTime * 0.012));
  float calm = mix(1.0, 0.3, smoothstep(12.0, 70.0, dist)); // far water reads as a mirror (and never shimmers)
  vec3 N = normalize(vec3(s.x * 0.16 * gust * calm, 1.0, s.y * 0.16 * gust * calm));

  // angle: dark water underfoot, almost a full mirror toward the horizon
  float cosT = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.1 + 0.9 * pow(1.0 - cosT, 4.0);

  #ifdef MIRROR
  vec4 uv = vUvR;
  uv.xy += N.xz * 0.17 * uv.w * (1.0 - smoothstep(10.0, 80.0, dist) * 0.6);
  vec3 refl = texture2DProj(tDiffuse, uv).rgb;
  #else
  vec3 R = reflect(-V, N);
  vec3 refl = mix(uHorizon, uMid, smoothstep(0.0, 0.3, R.y));
  refl = mix(refl, uZenith, smoothstep(0.3, 0.95, R.y));
  #endif

  vec3 col = mix(uDeep, refl, F);

  // the moon path: glints wherever a ripple tilts the moon toward the eye
  vec3 L = normalize(uMoonPos - vWorld);
  vec3 Ng = normalize(vec3(s.x * 0.3 * gust, 1.0, s.y * 0.3 * gust));
  float nh = max(dot(Ng, normalize(L + V)), 0.0);
  float glint = pow(nh, 1400.0) * 26.0 + pow(nh, 260.0) * 2.2 + pow(nh, 40.0) * 0.06;
  col += uMoonCol * glint * uMoonGlow * (0.35 + 0.65 * F);

  // haze toward the horizon, without washing the reflection out
  float fog = smoothstep(uFogNear, uFogFar, dist);
  col = mix(col, uFogColor, fog * (0.75 - 0.5 * F));

  col += (hash12(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`

const MOONLIGHT = new THREE.Color('#dfe6ff')
const DEEP = new THREE.Color('#03040c')

export default function Water({ quality, y, size = 600 }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)
  const dpr = useThree((s) => s.viewport.dpr)
  const mirror = quality !== 'low'
  const ripples = useMemo(() => rippleTexture(), [])

  const water = useMemo(() => {
    const geo = new THREE.PlaneGeometry(size, size)
    const shader = {
      uniforms: {
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        color: { value: new THREE.Color() },
        uRipples: { value: ripples },
        uNoise: { value: null }, // shared: set below, after the uniforms are cloned
        uTime: { value: 0 },
        uMoonGlow: { value: 1 },
        uFogNear: { value: 14 },
        uFogFar: { value: 58 },
        uMoonPos: { value: new THREE.Vector3() },
        uMoonCol: { value: new THREE.Color() },
        uDeep: { value: new THREE.Color() },
        uFogColor: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uZenith: { value: new THREE.Color() },
      },
      vertexShader: vert,
      fragmentShader: mirror ? `#define MIRROR\n${frag}` : frag,
    }
    const mesh = mirror
      ? new Reflector(geo, { textureWidth: 512, textureHeight: 512, clipBias: 0.003, shader })
      : new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...shader, uniforms: THREE.UniformsUtils.clone(shader.uniforms) }))
    mesh.material.uniforms.uNoise = noiseUniform
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    // drawn before the sky, so the sky is only worked out where the water leaves it visible
    mesh.renderOrder = -11
    if (mirror) {
      // Below 'high' the reflection is redrawn every other frame. The mirror keeps the view it
      // was drawn from, so in between it stays in place on the water; the ripples hide the rest.
      const reflect = mesh.onBeforeRender
      let n = 0
      mesh.onBeforeRender = (...args) => {
        const { every, stale } = mesh.userData
        if (n++ % (every || 1) && !stale) return
        mesh.userData.stale = false
        reflect(...args)
      }
    }
    return mesh
  }, [mirror, ripples, size, y])

  useEffect(() => {
    ripples.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
    ripples.needsUpdate = true
  }, [gl, ripples])

  // the mirror is drawn at a fraction of the screen: sharp enough once rippled
  useEffect(() => {
    if (!mirror) return
    const cap = quality === 'high' ? 1024 : 640 // longest side, so big screens don't pay more
    const k = Math.min(quality === 'high' ? 0.5 : 0.35, cap / (Math.max(width, height) * dpr))
    water.userData.every = quality === 'high' ? 1 : 2
    water.userData.stale = true // resizing empties the picture
    water.getRenderTarget().setSize(Math.round(width * dpr * k), Math.round(height * dpr * k))
  }, [water, mirror, quality, width, height, dpr])

  useEffect(
    () => () => {
      water.geometry.dispose()
      if (water.dispose) water.dispose()
      else water.material.dispose()
    },
    [water],
  )
  useEffect(() => () => ripples.dispose(), [ripples])

  useFrame((state) => {
    const u = water.material.uniforms
    u.uTime.value = state.clock.elapsedTime
    u.uMoonGlow.value = live.moonGlow
    u.uMoonPos.value.copy(live.moonPos)
    u.uMoonCol.value.copy(MOONLIGHT).lerp(live.glow, 0.15)
    u.uDeep.value.copy(DEEP).lerp(live.fog, 0.25)
    u.uHorizon.value.copy(live.horizon)
    u.uMid.value.copy(live.mid)
    u.uZenith.value.copy(live.zenith)
    if (scene.fog) {
      u.uFogColor.value.copy(scene.fog.color)
      u.uFogNear.value = scene.fog.near ?? 14
      u.uFogFar.value = scene.fog.far ?? 58
    }
  })

  return <primitive object={water} />
}
