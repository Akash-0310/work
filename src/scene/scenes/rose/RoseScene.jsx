import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { useApp } from '../../../store/useApp'
import CameraRig from '../../CameraRig'
import Ground from '../../Ground'
import { live } from '../../live'
import MemoryGallery from '../../MemoryGallery'
import Moon from '../../Moon'
import { MoonStream, Particles } from '../../Particles'
import Rose from '../../rose/Rose'
import Sculpture from '../../coderose/engine/Sculpture'
import { getSculpture } from '../../coderose/episodes'
import ShootingStars from '../../ShootingStars'
import { Clouds, SkyDome, Stars } from '../../Sky'
import Atmosphere from '../shared/Atmosphere'
import Turntable from '../../Turntable'

// each loads only when chosen
const Garden = lazy(() => import('../../garden/Garden'))
const Universe = lazy(() => import('../../universe/Universe'))

// The original world: a rose under the moon, with memories orbiting it.

function Lights({ quality, casts }) {
  const key = useRef()
  const moon = useRef()
  const rim = useRef()
  const scene = useThree((s) => s.scene)
  const shadows = casts && quality !== 'low' // code sculptures bring their own shadow map

  useEffect(() => {
    const m = moon.current
    const k = key.current
    m.target.position.set(0, 0.1, 0)
    scene.add(m.target)
    k.target.position.set(0, 0.2, 0)
    scene.add(k.target)
    return () => {
      scene.remove(m.target)
      scene.remove(k.target)
    }
  }, [scene])

  useFrame(() => {
    moon.current.position.copy(live.moonPos).normalize().multiplyScalar(14)
    moon.current.intensity = 1.5 * Math.min(1.8, live.moonGlow)
    rim.current.color.copy(live.accent).lerp(live.glow, 0.4)
  })

  return (
    <>
      <ambientLight intensity={0.22} color="#6f7cc0" />
      <hemisphereLight args={['#4a5a9a', '#1a0a1a', 0.45]} />
      <directionalLight
        ref={moon}
        color="#cdd8ff"
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-2.2}
        shadow-camera-right={2.2}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-3.4}
        shadow-camera-near={2}
        shadow-camera-far={30}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* warm golden key from the front-left */}
      <spotLight ref={key} position={[-4.5, 3.2, 5]} angle={0.42} penumbra={1} intensity={55} decay={2} color="#ffcf9e" />
      {/* lavender rim from behind for a glowing silhouette */}
      <pointLight ref={rim} position={[1.5, 2.2, -3.2]} intensity={18} decay={2} distance={12} color="#b49cff" />
    </>
  )
}

/** A tiny studio rendered once into an env-map: gives petals, sheen and dew real reflections. */
function MoonlightEnvironment() {
  return (
    <Environment resolution={64} frames={1} environmentIntensity={0.45}>
      <color attach="background" args={['#06061a']} />
      <Lightformer form="circle" intensity={5} color="#e6ecff" position={[6, 5, -8]} scale={4} />
      <Lightformer form="rect" intensity={2} color="#ff7aa2" position={[-6, 1, 4]} scale={[5, 3, 1]} />
      <Lightformer form="rect" intensity={1.4} color="#8c7cff" position={[5, 2, 6]} scale={[6, 2, 1]} />
      <Lightformer form="ring" intensity={1.2} color="#ffd9a8" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={4} />
    </Environment>
  )
}

/** Fog follows the mood-tinted horizon so the far ground melts into the sky. */
function FogTint() {
  const scene = useThree((s) => s.scene)
  useFrame(() => {
    if (scene.fog) scene.fog.color.copy(live.horizon).lerp(live.fog, 0.15)
  })
  return null
}

export default function RoseScene({ quality }) {
  const particles = useApp((s) => s.settings.particles)
  const shootingStars = useApp((s) => s.settings.shootingStars)
  const roseStyle = useApp((s) => s.settings.roseStyle)

  return (
    <>
      <Atmosphere color="#0a0f26" near={14} far={58} clear="#02030a" />
      <FogTint />
      <CameraRig />
      <Lights quality={quality} casts={roseStyle === 'classic'} />
      <SkyDome />
      <Stars count={quality === 'low' ? 1600 : 2600} />
      <Clouds quality={quality} />
      <Suspense fallback={null}>
        <MoonlightEnvironment />
        <Moon />
        <Turntable>
          {/* its own Suspense: choosing the garden must not blank the moon and lake while it loads */}
          <Suspense fallback={null}>
            {roseStyle === 'classic' ? (
              <Rose quality={quality} />
            ) : roseStyle === 'garden' ? (
              <Garden quality={quality} />
            ) : roseStyle === 'universe' ? (
              <Universe />
            ) : (
              <Sculpture id={getSculpture(roseStyle) ? roseStyle : 'code'} quality={quality} />
            )}
          </Suspense>
        </Turntable>
        <Ground quality={quality} />
      </Suspense>
      {particles && <Particles quality={quality} />}
      <MoonStream />
      <ShootingStars enabled={shootingStars} />
      <MemoryGallery />
    </>
  )
}
