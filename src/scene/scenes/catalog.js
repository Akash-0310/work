// Every 3D world the site can show. To add a new one:
//   1. make a folder next to this file with a component that renders the whole world
//      (its own camera rig, lights, sky, fog: see shared/ for helpers)
//   2. add an entry below. Nothing else needs to change: the picker, the HUD hint,
//      ambience, post-processing and the memories fallback all read from here.

export const SCENES = [
  {
    id: 'rose',
    label: 'Moonlit Rose',
    icon: '🌹',
    line: 'a rose under the moon, blooming for you',
    hint: 'touch the moon to open your memories · touch the rose to make it bloom · drag to turn it',
    ambient: null, // an ambience id here would switch the sound on when this world opens
    memories3d: true, // photos float around the rose; other worlds use the slideshow
    load: () => import('./rose/RoseScene'),
    effects: { bloom: 1.05, threshold: 0.68, vignette: 0.75, noise: 0.12 },
    // the code rose glows like FORM//FLUX: a light halo, characters stay crisp
    codeEffects: { bloom: 0.55, threshold: 0.8, vignette: 0.75, noise: 0.08 },
  },
  // Rain Walk and Sunset Beach are built (jungle/, beach/) but hidden for now:
  // move them from HIDDEN_SCENES back into this list to bring them back.
]

export const HIDDEN_SCENES = [
  {
    id: 'jungle',
    label: 'Rain Walk',
    icon: '🌧️',
    line: 'walking through a jungle on a rainy night',
    hint: 'drag to look around · keep walking',
    ambient: null,
    silent: true, // ambient sound (rain, waves...) is muted here; music still plays
    memories3d: false,
    load: () => import('./jungle/JungleScene'),
    effects: { bloom: 0.9, threshold: 0.62, vignette: 0.85, noise: 0.16 },
  },
  {
    id: 'beach',
    label: 'Sunset Beach',
    icon: '🌅',
    line: 'sitting on the sand, watching the sun go down',
    hint: 'drag to look around · breathe',
    ambient: null,
    silent: true,
    memories3d: false,
    load: () => import('./beach/BeachScene'),
    effects: { bloom: 0.85, threshold: 0.82, vignette: 0.55, noise: 0.07 },
  },
]

export const DEFAULT_SCENE = 'rose'

export const getScene = (id) => SCENES.find((s) => s.id === id) || SCENES[0]
