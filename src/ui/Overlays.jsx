import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { getScene } from '../scene/scenes/catalog'
import { useApp } from '../store/useApp'
import { importFiles, revealMemories, startJourney } from './actions'
import { useIdle } from './hooks'
import { IconClose, IconPause, IconPlay, IconSpark } from './Icons'
import { GALLERY_MODES } from './MemoriesPanel'
import { usePlayer } from '../store/usePlayer'

/* ---------- hidden message, written letter by letter ---------- */
export function MessageOverlay() {
  const at = useApp((s) => s.messageAt)
  const message = useApp((s) => s.settings.message)
  const hide = useApp((s) => s.hideMessage)
  const note = useApp((s) => s.messageText)
  const text = (note ?? message.text).trim()

  useEffect(() => {
    if (!at) return
    const t = setTimeout(hide, 7000 + text.length * 55)
    return () => clearTimeout(t)
  }, [at, text.length, hide])

  const words = text.split(/(\s+)/)
  let n = 0
  return (
    <AnimatePresence>
      {at > 0 && text && (
        <motion.div
          key={at}
          className="message"
          onClick={hide}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -10, filter: 'blur(10px)', transition: { duration: 1.4 } }}
          role="status"
        >
          <div className="message__text">
            {words.map((w, wi) =>
              /\s+/.test(w) ? (
                w.includes('\n') ? <br key={wi} /> : ' '
              ) : (
                <span key={wi} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
                  {[...w].map((ch, ci) => {
                    const d = 0.4 + n++ * 0.045
                    return (
                      <motion.span
                        key={ci}
                        style={{ display: 'inline-block' }}
                        initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
                        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                        transition={{ delay: d, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                      >
                        {ch}
                      </motion.span>
                    )
                  })}
                </span>
              ),
            )}
          </div>
          {message.signature && (
            <motion.div
              className="message__sig"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8 + text.length * 0.045, duration: 1.4 }}
            >
              — {message.signature}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ---------- moon clicked with no photos ---------- */
export function EmptyMemories() {
  const open = useApp((s) => s.emptyMemories)
  const set = useApp((s) => s.setEmptyMemories)
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => set(false)}>
          <motion.div
            className="modal glass"
            initial={{ y: 30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="modal__moon">🌕</div>
            <h3>The moon is waiting</h3>
            <p>It keeps the memories you give it. Add a few photographs, then touch the moon again.</p>
            <div className="btn-row">
              <button className="btn ghost" onClick={() => set(false)}>
                Later
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  set(false)
                  useApp.getState().openPanel('memories')
                }}
              >
                Add memories
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ---------- controls while memories float in 3D ---------- */
export function GalleryBar() {
  const gallery = useApp((s) => s.gallery)
  const show = gallery.open && gallery.mode !== 'slideshow'
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="gallery-bar glass"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          {GALLERY_MODES.map((m) => (
            <button
              key={m.id}
              className={`chip ${gallery.mode === m.id ? 'is-active' : ''}`}
              onClick={() => (m.id === gallery.mode ? null : revealMemories(m.id))}
              aria-pressed={gallery.mode === m.id}
            >
              {m.icon} <span className="lbl">{m.name}</span>
            </button>
          ))}
          <button className="chip" onClick={startJourney} title="Memory journey">
            <IconSpark size={15} /> <span className="lbl">Journey</span>
          </button>
          <button className="icon-btn sm" onClick={() => useApp.getState().closeGallery()} aria-label="Return memories to the moon">
            <IconClose size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ---------- drag files anywhere ---------- */
export function DropOverlay() {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  useEffect(() => {
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files')
    const enter = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current++
      setOver(true)
    }
    const overFn = (e) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const leave = () => {
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) setOver(false)
    }
    const drop = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current = 0
      setOver(false)
      if (useApp.getState().phase !== 'experience') return
      // songs come with the website; only photos can be dropped in
      if (e.dataTransfer.files?.length) importFiles(e.dataTransfer.files, { kind: 'photos' })
    }
    const reset = () => {
      depth.current = 0
      setOver(false)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', overFn)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('mr:dropdone', reset)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', overFn)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('mr:dropdone', reset)
    }
  }, [])
  const panelOpen = useApp((s) => s.panel)
  return (
    <AnimatePresence>
      {over && !panelOpen && (
        <motion.div className="drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="drop-overlay__ring">
            <div>
              <h3>Let them go…</h3>
              <p>your photos become memories</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismissToast)
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            className={`toast glass ${t.kind}`}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => dismiss(t.id)}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function CinematicControls() {
  const cinematic = useApp((s) => s.cinematic)
  const memoryMode = useApp((s) => s.memoryMode)
  const playing = usePlayer((s) => s.playing)
  const idle = useIdle(2500)

  useEffect(() => {
    if (!cinematic) return
    const onKey = (e) => {
      if (e.key !== 'Escape' || useApp.getState().lightbox != null) return
      const app = useApp.getState()
      if (app.memoryMode) return // the slideshow handles its own Escape
      app.setCinematic(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cinematic])

  if (!cinematic || memoryMode) return null
  return (
    <div className={`cine-exit glass ${idle ? 'is-hidden' : ''}`}>
      <button className="icon-btn" onClick={() => usePlayer.getState().toggle()} aria-label={playing ? 'Pause music' : 'Play music'}>
        {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
      </button>
      <button className="chip" onClick={() => useApp.getState().setCinematic(false)}>
        Exit cinematic
      </button>
    </div>
  )
}

// what a tap does, for centrepieces that are not a rose
const INVITES = { garden: 'touch the garden to wake it', universe: 'touch the sun to stir the words' }

export function Hint() {
  const invite = INVITES[useApp((st) => st.settings.roseStyle)]
  const sceneId = useApp((s) => s.settings.scene)
  const scene = getScene(sceneId)
  const [show, setShow] = useState(true)
  // each world shows its own hint for a while after you arrive
  useEffect(() => {
    setShow(true)
    const t = setTimeout(() => setShow(false), 11000)
    return () => clearTimeout(t)
  }, [scene.id])
  return (
    <AnimatePresence mode="wait">
      {show && scene.hint && (
        <motion.div
          key={scene.id}
          className="hint"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ delay: 1.6, duration: 1.4 }}
        >
          {invite ? scene.hint.replace('touch the rose to make it bloom', invite) : scene.hint}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
