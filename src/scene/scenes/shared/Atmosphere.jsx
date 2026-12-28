import { useThree } from '@react-three/fiber'
import { useLayoutEffect } from 'react'
import * as THREE from 'three'

/**
 * Sets the scene's fog and clear colour while a world is mounted.
 * Give `density` for exponential fog, or `near`/`far` for linear fog.
 * The fog object is exposed through `onFog` so a world can animate it.
 */
export default function Atmosphere({ color, near = 10, far = 60, density = 0, clear, onFog }) {
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)

  useLayoutEffect(() => {
    const fog = density ? new THREE.FogExp2(color, density) : new THREE.Fog(color, near, far)
    scene.fog = fog
    scene.background = null
    gl.setClearColor(clear || color)
    onFog?.(fog)
    return () => {
      if (scene.fog === fog) scene.fog = null
    }
  }, [scene, gl, color, near, far, density, clear, onFog])

  return null
}
