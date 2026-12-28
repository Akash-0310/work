import { AnimatePresence, motion } from 'framer-motion'
import { ACCEPT_IMAGES } from '../lib/media'
import { photoThumbUrl } from '../lib/sitePhotos'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { importFiles, revealMemories, startJourney } from './actions'
import { IconMoon, IconSpark, IconTrash } from './Icons'
import { Dropzone, Panel, Section } from './Panel'

export const GALLERY_MODES = [
  { id: 'orbit', icon: '💫', name: 'Orbit', desc: 'circling the rose in 3D' },
  { id: 'moonfall', icon: '🌙', name: 'Moonfall', desc: 'random memories drift from the moon' },
  { id: 'slideshow', icon: '🎞️', name: 'Slideshow', desc: 'a slow cinematic film' },
]

export default function MemoriesPanel() {
  const photos = useLibrary((s) => s.photos)
  const busy = useLibrary((s) => s.busy.photos)
  const mode = useApp((s) => s.settings.galleryMode)

  const remove = async (id) => {
    await useLibrary.getState().removePhoto(id)
    if (!useLibrary.getState().photos.length) useApp.getState().closeGallery()
  }

  return (
    <Panel title="Memories" sub="photographs that live inside the moon">
      <Dropzone
        accept={ACCEPT_IMAGES}
        title="Drop photos here"
        meta="or click to choose · JPG, PNG, WEBP · saved only in this browser"
        busy={busy}
        busyLabel={`keeping ${busy} ${busy === 1 ? 'memory' : 'memories'}…`}
        onFiles={(f) => importFiles(f, { kind: 'photos' })}
      />

      <Section label="Show them">
        <div className="row__hint" style={{ marginBottom: 10 }}>
          Tap the moon, or press below. They appear as{' '}
          <b>{(GALLERY_MODES.find((m) => m.id === mode) || GALLERY_MODES[0]).name}</b>. Change the animation in Settings.
        </div>
        <div className="btn-row">
          <button className="btn primary" disabled={!photos.length} onClick={() => revealMemories(mode)}>
            <IconMoon size={18} /> Reveal memories
          </button>
          <button className="btn" disabled={!photos.length} onClick={startJourney}>
            <IconSpark size={18} /> Memory journey
          </button>
        </div>
      </Section>

      <Section label={`Your memories · ${photos.length}`}>
        {photos.length === 0 ? (
          <div className="empty">The moon is still empty. Add your first photograph and it will keep it safe.</div>
        ) : (
          <div className="thumbs">
            <AnimatePresence initial={false}>
              {photos.map((p, i) => (
                <motion.div
                  key={p.id}
                  className="thumb"
                  layout
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.35 }}
                >
                  <img
                    src={photoThumbUrl(p)}
                    alt={p.name}
                    loading="lazy"
                    draggable={false}
                    onClick={() => useApp.getState().setLightbox(i)}
                  />
                  {!p.builtin && (
                    <button className="thumb__del" onClick={() => remove(p.id)} aria-label={`Delete ${p.name}`}>
                      <IconTrash size={14} />
                    </button>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </Section>
    </Panel>
  )
}
