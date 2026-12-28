import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { sampleLevels } from '../audio/engine'
import { getMood } from '../lib/moods'
import { ATMOSPHERES } from '../lib/palettes'
import { useApp } from '../store/useApp'
import { live } from './live'

// Eases every shared colour toward the current mood + atmosphere and samples audio.
export default function Director() {
  const mood = useApp((s) => s.mood)
  const atmosphere = useApp((s) => s.settings.atmosphere)
  const intensity = useApp((s) => s.settings.intensity)

  const targets = useMemo(() => {
    const a = ATMOSPHERES[atmosphere] || ATMOSPHERES.midnight
    const m = getMood(mood)
    const moodSky = new THREE.Color(m.sky)
    return {
      zenith: new THREE.Color(a.zenith),
      mid: new THREE.Color(a.mid).lerp(moodSky, 0.15),
      horizon: new THREE.Color(a.horizon).lerp(new THREE.Color(m.color), 0.05).multiplyScalar(0.8),
      fog: new THREE.Color(a.fog),
      accent: new THREE.Color(a.accent).lerp(new THREE.Color(m.glow), 0.4),
      moodSky,
      particle: new THREE.Color(m.particle),
      glow: new THREE.Color(m.glow),
    }
  }, [atmosphere, mood])

  useFrame((state, dt) => {
    const k = 1 - Math.exp(-dt * 1.2)
    for (const key in targets) live[key].lerp(targets[key], k)
    live.intensity += (intensity - live.intensity) * k
    live.time = state.clock.elapsedTime
    sampleLevels()
  })

  return null
}
