import { useThree } from '@react-three/fiber'
import { EffectComposer } from '@react-three/postprocessing'
import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectPass,
  NoiseEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

const DEFAULT = { bloom: 1.05, threshold: 0.68, vignette: 0.75, noise: 0.12 }

// A film grade in linear light, before the ACES curve: cold blue in the shadows,
// a touch of warmth in the lights, and a tiny colour shift toward the lens edges.
// Everything is meant to go unnoticed on its own.
const gradeFrag = /* glsl */ `
uniform float uSplit, uFringe;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec3 c = inputColor.rgb;
  vec2 d = uv - 0.5;
  vec2 off = d * dot(d, d) * uFringe;
  // shift only the scene underneath (inputBuffer), so bloom added earlier keeps its colour
  if (uFringe > 0.0) {
    vec3 base = texture2D(inputBuffer, uv).rgb;
    c.r += texture2D(inputBuffer, uv + off).r - base.r;
    c.b += texture2D(inputBuffer, uv - off).b - base.b;
  }
  float l = dot(max(c, 0.0), vec3(0.2126, 0.7152, 0.0722));
  float shadow = 1.0 - smoothstep(0.0, 0.25, l);
  float light = smoothstep(0.45, 1.5, l);
  c *= mix(vec3(1.0), vec3(0.9, 0.96, 1.12), shadow * uSplit);
  c *= mix(vec3(1.0), vec3(1.06, 1.01, 0.93), light * uSplit);
  outputColor = vec4(c, inputColor.a);
}`

class GradeEffect extends Effect {
  constructor({ split = 1, fringe = 0.012 } = {}) {
    super('GradeEffect', gradeFrag, {
      uniforms: new Map([
        ['uSplit', new THREE.Uniform(split)],
        ['uFringe', new THREE.Uniform(fringe)],
      ]),
    })
  }
}

/** Bloom worked out from a half-size picture: a blur looks the same at a quarter of the pixels. */
class HalfBloom extends BloomEffect {
  setSize(width, height) {
    super.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
  }
}

/**
 * Post-processing; each world tunes it through `effects` in scenes/catalog.js.
 * Everything runs in one full-screen pass, built by hand: the ready-made components
 * always give tone mapping a pass of its own, which made three of them.
 */
export default function Effects({ quality, preset = DEFAULT }) {
  const p = { ...DEFAULT, ...preset }
  const camera = useThree((s) => s.camera)
  const low = quality === 'low'

  const film = useMemo(() => {
    // bloom has one level fewer than the default 8, since it starts one level down
    const bloom = new HalfBloom({ mipmapBlur: true, levels: 7, luminanceThreshold: p.threshold, luminanceSmoothing: 0.28, radius: 0.78 })
    const grade = new GradeEffect()
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })
    const vignette = new VignetteEffect({ offset: 0.22, darkness: p.vignette })
    const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.COLOR_DODGE })
    return { bloom, grade, noise, pass: new EffectPass(camera, bloom, grade, tone, vignette, noise) }
  }, [camera, p.threshold, p.vignette])
  useEffect(() => () => film.pass.dispose(), [film]) // takes its effects with it

  useEffect(() => {
    film.bloom.intensity = low ? p.bloom * 0.76 : p.bloom
    film.grade.uniforms.get('uFringe').value = low ? 0 : 0.012
    film.noise.blendMode.opacity.value = p.noise
  }, [film, low, p.bloom, p.noise])

  return (
    <EffectComposer multisampling={quality === 'high' ? 2 : 0} disableNormalPass>
      {/* no dispose={null} here: on a primitive it would overwrite the pass's own dispose() */}
      <primitive object={film.pass} />
    </EffectComposer>
  )
}
