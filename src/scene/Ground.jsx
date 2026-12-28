import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { levels } from '../audio/engine'
import { live } from './live'

export const GROUND_Y = -3.45

const glowFrag = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uLevel, uBeat;
varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float glow = exp(-r * r * 5.0) * (0.55 + uLevel * 0.9);
  float rings = (0.5 + 0.5 * sin(r * 26.0 - uTime * 1.4)) * exp(-r * 2.6) * (0.07 + uBeat * 0.18);
  float v = (glow + rings) * smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(uColor * v, v);
}`

export default function Ground({ quality }) {
  const uniforms = useMemo(
    () => ({ uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uLevel: { value: 0 }, uBeat: { value: 0 } }),
    [],
  )
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime * live.intensity
    uniforms.uColor.value.copy(live.glow).lerp(live.particle, 0.3).multiplyScalar(0.55)
    uniforms.uLevel.value = THREE.MathUtils.damp(uniforms.uLevel.value, levels.bass * live.intensity, 3, 1 / 60)
    uniforms.uBeat.value = THREE.MathUtils.damp(uniforms.uBeat.value, levels.beat * live.intensity, 3, 1 / 60)
  })

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={GROUND_Y}>
        <planeGeometry args={[240, 240]} />
        {quality === 'low' ? (
          <meshStandardMaterial color="#04050c" roughness={0.3} metalness={0.85} />
        ) : (
          <MeshReflectorMaterial
            blur={[240, 70]}
            resolution={quality === 'high' ? 512 : 256}
            mixBlur={0.85}
            mixStrength={2.6}
            mixContrast={1}
            roughness={0.9}
            depthScale={0.8}
            minDepthThreshold={0.35}
            maxDepthThreshold={1.4}
            color="#06081a"
            metalness={0.55}
            mirror={0.7}
          />
        )}
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={GROUND_Y + 0.02} renderOrder={4}>
        <planeGeometry args={[11, 11]} />
        <shaderMaterial
          vertexShader={`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`}
          fragmentShader={glowFrag}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}
