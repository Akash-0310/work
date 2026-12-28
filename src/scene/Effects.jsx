import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { Effect, EffectAttribute, ToneMappingMode } from 'postprocessing'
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
  vec3 base = texture2D(inputBuffer, uv).rgb;
  c.r += texture2D(inputBuffer, uv + off).r - base.r;
  c.b += texture2D(inputBuffer, uv - off).b - base.b;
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
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([
        ['uSplit', new THREE.Uniform(split)],
        ['uFringe', new THREE.Uniform(fringe)],
      ]),
    })
  }
}

function Grade({ fringe }) {
  const effect = useMemo(() => new GradeEffect(), [])
  useEffect(() => {
    effect.uniforms.get('uFringe').value = fringe
  }, [effect, fringe])
  useEffect(() => () => effect.dispose(), [effect])
  return <primitive object={effect} dispose={null} />
}

/** Post-processing; each world tunes it through `effects` in scenes/catalog.js. */
export default function Effects({ quality, preset = DEFAULT }) {
  const p = { ...DEFAULT, ...preset }
  return (
    <EffectComposer multisampling={quality === 'high' ? 2 : 0} disableNormalPass>
      <Bloom
        mipmapBlur
        intensity={quality === 'low' ? p.bloom * 0.76 : p.bloom}
        luminanceThreshold={p.threshold}
        luminanceSmoothing={0.28}
        radius={0.78}
      />
      <Grade fringe={quality === 'low' ? 0 : 0.012} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={p.vignette} />
      <Noise premultiply opacity={p.noise} />
    </EffectComposer>
  )
}
