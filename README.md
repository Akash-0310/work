# Moonlit Rose 🌹🌙

An immersive, interactive 3D night: a procedurally grown rose under a glowing moon, with your own photographs and a music player that follows your mood. Everything runs in the browser. Photos, songs and settings are stored locally in IndexedDB, so there's no backend or account.

## Run it locally

Requirements: **Node.js 18+**.

```bash
cd you-also
npm install        # first time only
npm run dev        # open http://localhost:5173
```

Production build:

```bash
npm run build      # outputs to dist/
npm run preview    # serves the built site at http://localhost:4173
```

`dist/` is a fully static site, so you can host it anywhere (Netlify, Vercel, GitHub Pages, any web server).

## Using it

| Action | How |
| --- | --- |
| Start | Press **Enter**. The click also unlocks audio, so browser autoplay rules are respected. |
| Pick a mood | Choose one of nine moods on arrival or from the ♥ dock button. A matching song starts playing. |
| Make the rose bloom | Click or tap the rose. It opens a little further or settles back, particles burst, and one of 50 little notes appears (on strength, beauty, being a safe place, courage, rest and worth). They come from a shuffled deck, so none repeats until all 50 have been shown. You can switch the rose back to your own message in Settings; edit the notes in `src/lib/notes.js`. The rose grows from a bud when you enter, and folds back and regrows whenever you change its colour. |
| See memories | Click or tap the **moon**. Photos emerge along a moonbeam. Click the moon again to send them back. |
| Look around | Drag to orbit, scroll or pinch to zoom. The camera drifts back home when idle. |
| Add files | Drag photos and songs **anywhere** onto the page, or use the Memories and Music panels. |
| Cinematic mode | ⛶ in the dock hides the interface. Press `Esc` to exit. |

**Memory presentations:**
- **Orbit:** glowing cards circle the rose in 3D.
- **Moonfall:** random photos drift down from the moon and dissolve.
- **Slideshow:** a slow Ken Burns film.
- **Memory journey:** a title card, your photos and your message, with music, in cinematic mode.

Click any card or thumbnail to open the full-screen lightbox. Use ←/→, swipe, or `Esc`.

**Music:**
- MP3, M4A, FLAC, OGG, WAV and similar formats. Titles, artists, cover art and length are read from the file's tags (MP3, M4A and FLAC). When a file has no tags, the filename is used, e.g. `Artist - Title.mp3` (leading track numbers are dropped).
- When a mood has no songs, the player falls back to a related mood (e.g. Lonely → Sad → Nostalgic), then to untagged songs, then to the whole library. A toast says what it chose.
- The player has shuffle, repeat (off, all, one), seek, volume, and media-key / lock-screen controls.

**Built-in songs (the only way songs are added):** the music ships with the website, and visitors only listen. The site has no song upload, and dropping audio files onto the page is ignored (photos can still be added as memories).
1. Put your downloaded songs in `A/music/` (the folder next to this project). Songs straight in `music/` have no mood and play for every mood. To give songs a mood, put them in a mood folder: `music/romantic/`, `music/sad+lonely/` (use `+` for several moods). Moods: romantic, happy, sad, peaceful, nostalgic, lonely, energetic, dreamy, relaxed. A different folder works too: `npm run music -- "D:\My Music"`.
2. Run `npm run music`. It reads each song's title, artist, cover and length (from its tags, or from `Artist - Title.mp3` filenames and `Song.jpg` / `cover.jpg` images). It then writes `public/music/`:
   - `a/` holds the audio and `c/` the covers. File names include a content hash, so browsers cache each song permanently and never download it twice.
   - `manifest.json` is the playlist (a few KB), checked again on each visit so new songs appear straight away.
3. Deploy as usual. The songs stream from your own site (the visualizer reacts to them) and load only when played.

**Built-in photos:** put photos (JPG, PNG, WEBP) in `A/photo/` and run `npm run media` (or `npm run photos` for `public/photos/`). They are copied to the media folder (content-hashed, cached forever, listed in `photos/manifest.json`) and appear in Memories, the 3D gallery and the journey for every visitor, in file-name order. They can't be deleted from the site. Keep each photo around 1600 px / under 1 MB so it loads fast; the script warns about anything over 2.5 MB. Photos dropped onto the page are still added, but only in that browser.

**Optimisation:** if [ffmpeg](https://ffmpeg.org/download.html) is installed (or `FFMPEG_PATH` points to it), `npm run music` also:
- re-encodes every song to a ~165 kbps VBR MP3, typically 40–70% smaller than a 320 kbps or WAV download, with no audible difference;
- evens out loudness to −14 LUFS, so no song suddenly blasts louder than the last;
- strips the embedded artwork from the audio and shrinks covers to 400 px.

Without ffmpeg the files are copied unchanged, so download MP3s at 128–192 kbps. The script warns about WAV/FLAC files or anything over 15 MB. Re-runs are incremental: only new or changed songs are processed, and removed songs are deleted from `public/music/`.

**Deploying (Netlify, automatic):** every push to `main` on GitHub builds and publishes the site (`netlify.toml`). The repo holds only the code: songs and photos stay out of it and live on a second Netlify site, the media site, which the main site passes `/music/*` and `/photos/*` through to (same address, so the music-reactive visuals keep working).
- Code changes: commit and `git push` to `main`. Netlify builds it (`npm run build`) and it goes live in a minute or two.
- New songs or photos: put them in `A/music/` or `A/photo/`, run `npm run media`, and drag the folder `A/netlify-media` onto the media site's Deploys page. No code push is needed; the next visit picks them up.
- The media site's address is set in `netlify.toml` (`rose-foru-media.netlify.app`); change both redirects there if it is named differently.
- With hundreds of songs, keep an eye on Netlify's bandwidth allowance: every first play downloads the song once (passed-through files count on both sites).

**Weather (optional):** the Mood panel can read the current weather through the free Open-Meteo API, using your location (with permission) or a typed city. It suggests moods and a matching ambience. It needs no API key.

**Settings:**
- Rose colour (7 palettes) and sky atmosphere (5).
- Particles and shooting stars on or off.
- Animation intensity and render quality. Quality defaults to **Auto**: it picks a starting tier for the device and steps down once if the frame rate stays low. It never switches back and forth.
- Music volume, plus synthesized ambience (rain, wind, crickets, waves) with its own volume.
- Your hidden message and signature, and when it appears.
- Slideshow pace and storage usage. You can also erase everything.

## How it's built

- **React 18 + Vite**, **Three.js** via **React Three Fiber** and **drei**, **postprocessing** (bloom, ACES tone mapping, vignette, grain), **Framer Motion**, **zustand** and **Dexie** (IndexedDB).
- **The rose** (`src/scene/rose/`) uses no model files:
  - 32 petals are parametric surfaces arranged on the golden angle. Each petal is integrated along a bending centreline, with cupping, rolled-back margins, ruffles and a heart notch.
  - Morph targets blend between the closed and bloomed shapes.
  - The material is a velvet `MeshPhysicalMaterial` with sheen, a painted vein texture and baked ambient occlusion.
  - The stem is a tapered tube with thorns and serrated compound leaves.
- **Her garden** (`src/scene/garden/`, a centrepiece in Settings): a floating island of flowers that light up at night, with grass, fireflies and butterflies. The flower pictures and their look come from [Her Garden](https://github.com/Argupta99/creative-code-reels/tree/main/her-garden) by Arpita Tech AI (@arpita_techai), ISC licence; see `public/garden/CREDIT.txt`.
- **I miss you** (`src/scene/universe/`, a centrepiece in Settings): a sun with orbits written in ten languages; edit `PHRASES` in `Universe.jsx` to change the words. After [i-miss-you-universe](https://github.com/Argupta99/creative-code-reels/tree/main/i-miss-you-universe) by Arpita Tech AI (@arpita_techai).
- **The New Year card** (`/midnight`, `src/midnight/`): a countdown made of stars and a letter that stays sealed until midnight, India time. In dev, `/midnight/?left=15` starts 15 seconds before midnight and `?left=0` just after. Dog photos are credited in `public/midnight-dogs/CREDIT.txt`.
- **The moon:** the lunar surface (maria, lit crater rims, ray systems) is painted procedurally at startup. It has a shader halo with rotating rays and a volumetric moonbeam reaching down toward the rose.
- **The sky:**
  - A gradient dome with an fbm nebula, a faint Milky Way band and moonlight scattering.
  - 2,600 twinkling stars and drifting fbm cloud layers with silver linings.
  - Low mist and shooting stars.
  - A reflective pool with audio-reactive ripples.
- **Audio:** `<audio>` → Web Audio analyser. Bass, mid and treble levels drive the particles, rose pulse, moon glow and ground ripples, and songs crossfade on change. The ambience is synthesized live with Web Audio, so it needs no sound files.
- **Memory safety:** every Blob gets exactly one object URL, revoked when its item is deleted. 3D textures use 1024 px WebP thumbnails and are disposed on delete. Full-resolution originals are loaded only in the lightbox and slideshow.
- **Performance:** the 3D chunk is lazy-loaded behind the intro, the pixel ratio is fixed per tier (it never changes mid-session, so the canvas never flashes), and there are three quality tiers (the low tier drops shadows, reflections and some particles). Reduced-motion preferences are respected in the UI.

## Notes

- Media is stored only in **this browser on this device**. Clearing site data removes it. The app asks the browser for persistent storage so it isn't evicted automatically.
- Private or incognito windows may block or limit IndexedDB.
- Needs WebGL for the 3D world. Without WebGL, music and memories still work.
