import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'

const DEFAULT = { bloom: 1.05, threshold: 0.68, vignette: 0.75, noise: 0.12 }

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
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={p.vignette} />
      <Noise premultiply opacity={p.noise} />
    </EffectComposer>
  )
}
