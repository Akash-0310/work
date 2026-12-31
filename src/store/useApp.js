import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_SCENE, getScene } from '../scene/scenes/catalog'

/** The quality tier actually in use (resolves 'auto'). */
export const selectQuality = (s) => {
  const q = selectResolution(s)
  return q === 'minimum' ? 'low' : q
}

/** The same, telling apart 'minimum': the low tier with fewer pixels, for chips that are throttling. */
export const selectResolution = (s) => (s.settings.quality === 'auto' ? s.autoQuality : s.settings.quality)

export const DEFAULT_SETTINGS = {
  scene: DEFAULT_SCENE, // which 3D world is showing, see scene/scenes/catalog.js
  roseColor: 'crimson',
  roseStyle: 'code', // centrepiece: code | butterfly (code sculptures, after FORM//FLUX) | garden | universe | classic
  atmosphere: 'midnight',
  particles: true,
  shootingStars: true,
  intensity: 1, // animation intensity 0..1.5
  quality: 'auto', // auto | high | balanced | low
  musicVolume: 0.8,
  ambient: null, // rain | wind | night | waves | null
  ambientVolume: 0.45,
  askMood: true,
  galleryMode: 'orbit', // orbit | moonfall | slideshow
  gallerySpin: true, // camera turns 360° around the rose while memories float
  slideSeconds: 6,
  message: {
    text: 'Of all the stars in this endless sky,\nmy heart still finds its way to you.',
    signature: 'forever yours',
    onRose: true,
    roseNotes: true, // rose shows one of 50 rotating notes instead of the message above
    onMoon: false,
  },
}

let toastId = 0

/** What the graphics chip can take, by name: core counts say nothing about it. Null when unknown. */
function tierByGraphics() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    if (/swiftshader|llvmpipe|intel.*\bu?hd\b/i.test(name)) return 'low'
    if (/intel(?!.*\barc\b)/i.test(name)) return 'balanced'
  } catch {
    // no WebGL 2, or the browser hides the name: the frame rate decides
  }
  return null
}

/** First guess for 'auto' quality before any frames are measured. */
function guessQuality() {
  if (typeof window === 'undefined') return 'high'
  const known = tierByGraphics()
  if (known) return known
  const touch = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency || 4
  if (touch && Math.min(screen.width, screen.height) < 820) return 'balanced'
  return cores >= 8 ? 'high' : 'balanced'
}

const TIERS = ['high', 'balanced', 'low', 'minimum']

export const useApp = create(
  persist(
    (set, get) => ({
      phase: 'intro', // intro | mood | experience
      panel: null, // memories | music | mood | settings
      cinematic: false,
      mood: null,
      gallery: { open: false, mode: 'orbit', openedAt: 0 },
      lightbox: null, // index into photos or null
      memoryMode: false,
      messageAt: 0, // timestamp the hidden message was last revealed (0 = hidden)
      messageText: null, // note shown instead of the Settings message
      emptyMemories: false,
      // scene "events" — timestamps the 3D scene reacts to
      moonPulseAt: 0,
      roseBloomAt: 0,
      bloomOpen: false,
      burst: { at: 0, from: 'rose' },
      toasts: [],
      settings: DEFAULT_SETTINGS,
      autoQuality: guessQuality(),
      // only ever steps down, so the canvas never oscillates between resolutions
      degradeQuality: () => {
        const i = TIERS.indexOf(get().autoQuality)
        if (i < TIERS.length - 1) set({ autoQuality: TIERS[i + 1] })
        return i < TIERS.length - 1
      },

      setPhase: (phase) => set({ phase }),
      openPanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
      closePanel: () => set({ panel: null }),
      setCinematic: (cinematic) => set({ cinematic, panel: null }),
      setMood: (mood) => set({ mood }),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      updateMessage: (patch) =>
        set((s) => ({ settings: { ...s.settings, message: { ...s.settings.message, ...patch } } })),
      resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
      // Change world. A world can suggest an ambience (rain for the jungle, waves for the beach).
      setScene: (id) =>
        set((s) => {
          const scene = getScene(id)
          return {
            settings: { ...s.settings, scene: scene.id, ambient: scene.ambient ?? s.settings.ambient },
            gallery: { ...s.gallery, open: false },
            bloomOpen: false,
          }
        }),

      openGallery: (mode) =>
        set((s) => ({
          gallery: { open: true, mode: mode || s.settings.galleryMode, openedAt: performance.now() },
          panel: null,
        })),
      setGalleryMode: (mode) =>
        set((s) => ({ gallery: { ...s.gallery, mode }, settings: { ...s.settings, galleryMode: mode } })),
      closeGallery: () => set((s) => ({ gallery: { ...s.gallery, open: false } })),
      setLightbox: (lightbox) => set({ lightbox }),
      setMemoryMode: (memoryMode) => set({ memoryMode, panel: null }),
      // text: a one-off note (e.g. from the rose); omitted → the message written in Settings
      showMessage: (text = null) => set({ messageAt: performance.now(), messageText: text }),
      hideMessage: () => set({ messageAt: 0 }),
      setEmptyMemories: (emptyMemories) => set({ emptyMemories }),

      pulseMoon: () => set({ moonPulseAt: performance.now(), burst: { at: performance.now(), from: 'moon' } }),
      bloomRose: () =>
        set((s) => ({
          roseBloomAt: performance.now(),
          bloomOpen: !s.bloomOpen,
          burst: { at: performance.now(), from: 'rose' },
        })),

      toast: (text, kind = 'info') => {
        const id = ++toastId
        set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }))
        setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 5200 : 3600)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'moonlit-rose:settings',
      version: 6,
      partialize: (s) => ({ settings: s.settings, mood: s.mood, autoQuality: s.autoQuality === 'minimum' ? 'low' : s.autoQuality }), // a hot laptop cools down: minimum lasts one visit
      migrate: (state, version) => {
        // v1 defaulted to a fixed 'high' tier; move everyone to adaptive quality
        if (version < 2 && state?.settings?.quality === 'high') state.settings.quality = 'auto'
        // v2 worlds switched on rain / waves by themselves; worlds are silent now
        const st = state?.settings
        if (version < 3 && st && ['jungle', 'beach'].includes(st.scene) && ['rain', 'waves'].includes(st.ambient)) st.ambient = null
        // v3 could still carry that ambience into the rose world: start everyone from silence once
        if (version < 4 && st) st.ambient = null
        // v4 judged devices by the old, much heavier renderer: let them be measured afresh
        if (version < 5 && state) delete state.autoQuality
        // the bouquet is no longer offered
        if (version < 6 && st?.roseStyle === 'bouquet') st.roseStyle = DEFAULT_SETTINGS.roseStyle
        return state
      },
      merge: (persisted, current) => ({
        ...current,
        ...persisted,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(persisted?.settings || {}),
          message: { ...DEFAULT_SETTINGS.message, ...(persisted?.settings?.message || {}) },
        },
      }),
    },
  ),
)
