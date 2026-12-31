import { useEffect, useState } from 'react'
import { AMBIENTS } from '../audio/ambient'
import { db } from '../lib/db'
import { ATMOSPHERES, ROSE_COLORS } from '../lib/palettes'
import { revokePrefix } from '../lib/urlCache'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { usePlayer } from '../store/usePlayer'
import { getScene, SCENES } from '../scene/scenes/catalog'
import { GALLERY_MODES } from './MemoriesPanel'
import { ScenePicker } from './ScenesPanel'
import { Panel, Range, Section, Switch } from './Panel'
import { SCULPTURES } from '../scene/coderose/episodes'

function Row({ label, hint, children }) {
  return (
    <div className="row">
      <div>
        <div className="row__label">{label}</div>
        {hint && <div className="row__hint">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function StorageInfo() {
  const [est, setEst] = useState(null)
  const photos = useLibrary((s) => s.photos.length)
  const songs = useLibrary((s) => s.songs.length)
  useEffect(() => {
    navigator.storage?.estimate?.().then(setEst).catch(() => {})
  }, [photos, songs])
  if (!est) return null
  const mb = (b) => (b / 1024 / 1024).toFixed(b > 1e9 ? 0 : 1)
  return (
    <div className="row__hint">
      Using {mb(est.usage)} MB of about {mb(est.quota)} MB available in this browser.
    </div>
  )
}

export default function SettingsPanel() {
  const s = useApp((st) => st.settings)
  const update = useApp((st) => st.updateSettings)
  const updateMessage = useApp((st) => st.updateMessage)
  const autoQuality = useApp((st) => st.autoQuality)
  // rose colour, atmosphere, particles and the 3D memories only exist in the rose world
  const rose = getScene(s.scene).id === 'rose'

  const eraseAll = async () => {
    if (!window.confirm('Erase every photo and song saved in this browser? This cannot be undone.')) return
    await usePlayer.getState().stop()
    await db.photos.clear()
    await db.songs.clear()
    revokePrefix('')
    useLibrary.setState((s) => ({ photos: s.photos.filter((x) => x.builtin), songs: s.songs.filter((x) => x.builtin) }))
    usePlayer.getState().refreshQueue()
    useApp.getState().closeGallery()
    useApp.getState().toast('Everything has been erased')
  }

  return (
    <Panel title="Settings" sub="shape the night to your liking">
      {SCENES.length > 1 && (
        <Section label="World">
          <ScenePicker />
        </Section>
      )}

      {rose && (
        <>
      <Section label="Centrepiece">
        <div className="modes">
          {[{ id: 'classic', label: 'Classic rose' }, ...SCULPTURES, { id: 'garden', label: 'Her garden' }, { id: 'universe', label: 'I miss you' }].map((m) => (
            <button
              key={m.id}
              className={`mode ${s.roseStyle === m.id ? 'is-active' : ''}`}
              onClick={() => update({ roseStyle: m.id })}
              aria-pressed={s.roseStyle === m.id}
            >
              {m.label}
            </button>
          ))}
        </div>
      </Section>

      {['code', 'classic'].includes(s.roseStyle) && (
      <Section label="Rose colour">
        <div className="swatches">
          {Object.entries(ROSE_COLORS).map(([id, c]) => (
            <button
              key={id}
              className={`swatch ${s.roseColor === id ? 'is-active' : ''}`}
              style={{ '--sw': c.swatch, '--ring': c.ring || c.swatch }}
              onClick={() => update({ roseColor: id })}
              aria-label={c.label}
              title={c.label}
            />
          ))}
        </div>
      </Section>
      )}

      <Section label="Memories animation">
        <div className="modes">
          {GALLERY_MODES.map((m) => (
            <button
              key={m.id}
              className={`mode ${s.galleryMode === m.id ? 'is-active' : ''}`}
              onClick={() => useApp.getState().setGalleryMode(m.id)}
              aria-pressed={s.galleryMode === m.id}
            >
              <span className="mode__icon">{m.icon}</span>
              <span className="mode__name">{m.name}</span>
              <span className="mode__desc">{m.desc}</span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <Row label="Turn the whole night 360°" hint="the view circles the rose while memories float">
            <Switch on={s.gallerySpin !== false} onChange={(v) => update({ gallerySpin: v })} label="Turn the whole night 360°" />
          </Row>
        </div>
        <div className="row__hint" style={{ marginTop: 4 }}>
          Tap the moon to start it.
        </div>
      </Section>

      <Section label="Atmosphere">
        <div className="chips">
          {Object.entries(ATMOSPHERES).map(([id, a]) => (
            <button
              key={id}
              className={`chip ${s.atmosphere === id ? 'is-active' : ''}`}
              style={{ '--c': a.accent }}
              onClick={() => update({ atmosphere: id })}
            >
              {a.label}
            </button>
          ))}
        </div>
      </Section>
        </>
      )}

      <Section label="Visuals">
        {rose && (
          <>
            <Row label="Floating particles">
              <Switch on={s.particles} onChange={(v) => update({ particles: v })} label="Floating particles" />
            </Row>
            <Row label="Shooting stars">
              <Switch on={s.shootingStars} onChange={(v) => update({ shootingStars: v })} label="Shooting stars" />
            </Row>
          </>
        )}
        <div className="field" style={{ marginTop: 8 }}>
          <Row label="Animation intensity" hint={s.intensity < 0.4 ? 'very still' : s.intensity > 1.2 ? 'lively' : 'gentle'} />
          <Range value={s.intensity} min={0} max={1.5} onChange={(v) => update({ intensity: v })} label="Animation intensity" />
        </div>
        <Row label="Quality" hint={s.quality === 'auto' ? `adapts to this device · now ${autoQuality}` : 'lower it on older devices'}>
          <select className="select" value={s.quality} onChange={(e) => update({ quality: e.target.value })} aria-label="Quality">
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="balanced">Balanced</option>
            <option value="low">Battery saver</option>
          </select>
        </Row>
      </Section>

      <Section label="Sound">
        <div className="field">
          <Row label="Music volume" hint={`${Math.round(s.musicVolume * 100)}%`} />
          <Range value={s.musicVolume} onChange={(v) => update({ musicVolume: v })} label="Music volume" />
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <div className="row__label">Ambient sound</div>
          {getScene(s.scene).silent && (
            <div className="row__hint" style={{ marginBottom: 8 }}>
              Muted in {getScene(s.scene).label}. It plays again in the Moonlit Rose.
            </div>
          )}
          <div className="chips">
            <button className={`chip ${!s.ambient ? 'is-active' : ''}`} onClick={() => update({ ambient: null })}>
              Silence
            </button>
            {AMBIENTS.map((a) => (
              <button key={a.id} className={`chip ${s.ambient === a.id ? 'is-active' : ''}`} onClick={() => update({ ambient: a.id })}>
                {a.icon} {a.label}
              </button>
            ))}
          </div>
          {s.ambient && (
            <>
              <Row label="Ambience volume" hint={`${Math.round(s.ambientVolume * 100)}%`} />
              <Range value={s.ambientVolume} onChange={(v) => update({ ambientVolume: v })} label="Ambience volume" />
            </>
          )}
        </div>
      </Section>

      <Section label="Hidden message">
        <div className="field">
          <textarea
            className="text-input"
            value={s.message.text}
            onChange={(e) => updateMessage({ text: e.target.value })}
            maxLength={400}
            placeholder="Write something only they will find…"
            aria-label="Message"
          />
          <input
            className="text-input"
            value={s.message.signature}
            onChange={(e) => updateMessage({ signature: e.target.value })}
            maxLength={60}
            placeholder="signature"
            aria-label="Signature"
          />
        </div>
        <Row label="Reveal when the rose is touched">
          <Switch on={s.message.onRose} onChange={(v) => updateMessage({ onRose: v })} label="Reveal on rose" />
        </Row>
        <Row label="Rose shows a new note every tap" hint="50 notes on strength, beauty and always having you. Turn off to show your own message instead.">
          <Switch on={s.message.roseNotes !== false} onChange={(v) => updateMessage({ roseNotes: v })} label="Rose notes" />
        </Row>
        <Row label="Reveal when the moon is touched">
          <Switch on={s.message.onMoon} onChange={(v) => updateMessage({ onMoon: v })} label="Reveal on moon" />
        </Row>
        <button className="btn sm" style={{ marginTop: 6 }} onClick={() => useApp.getState().showMessage()} disabled={!s.message.text.trim()}>
          Preview message
        </button>
      </Section>

      <Section label="Experience">
        <Row label="Ask how I feel on arrival">
          <Switch on={s.askMood} onChange={(v) => update({ askMood: v })} label="Ask mood on arrival" />
        </Row>
        <div className="field">
          <Row label="Slideshow pace" hint={`${s.slideSeconds}s per photo`} />
          <Range value={s.slideSeconds} min={3} max={15} step={1} onChange={(v) => update({ slideSeconds: v })} label="Slideshow pace" />
        </div>
      </Section>

      <Section label="Storage">
        <StorageInfo />
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn sm" onClick={() => useApp.getState().resetSettings()}>
            Reset settings
          </button>
          <button className="btn sm danger" onClick={eraseAll}>
            Erase all media
          </button>
        </div>
      </Section>
    </Panel>
  )
}
