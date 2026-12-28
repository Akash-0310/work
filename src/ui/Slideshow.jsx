import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { useIdle } from './hooks'
import { IconChevronL, IconChevronR, IconClose, IconPause, IconPlay } from './Icons'
import { useOriginal } from './Lightbox'

const KB = [
  { from: { scale: 1.02, x: '-1.5%', y: '1%' }, to: { scale: 1.12, x: '1.5%', y: '-1%' } },
  { from: { scale: 1.12, x: '1%', y: '-1%' }, to: { scale: 1.02, x: '-1%', y: '1%' } },
  { from: { scale: 1.04, x: '1.5%', y: '1.5%' }, to: { scale: 1.13, x: '-1%', y: '-1%' } },
  { from: { scale: 1.1, x: '-1%', y: '-1.5%' }, to: { scale: 1.03, x: '1%', y: '1%' } },
]

function shuffled(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function Slide({ photo, seconds, variant }) {
  const url = useOriginal(photo)
  const kb = KB[variant % KB.length]
  if (!url) return null
  return (
    <motion.div
      className="slideshow__layer"
      style={{ position: 'absolute', inset: 0 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.8, ease: 'easeInOut' }}
    >
      <div className="slideshow__bg" style={{ backgroundImage: `url(${url})` }} />
      <div className="slideshow__frame">
        <motion.img
          className="slideshow__img"
          src={url}
          alt={photo.name}
          draggable={false}
          initial={kb.from}
          animate={kb.to}
          transition={{ duration: seconds + 2, ease: 'linear' }}
        />
      </div>
    </motion.div>
  )
}

function TitleCard({ text, sub }) {
  return (
    <motion.div
      className="journey-title"
      initial={{ opacity: 0, filter: 'blur(16px)' }}
      animate={{ opacity: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, filter: 'blur(16px)' }}
      transition={{ duration: 1.8 }}
    >
      <div>
        <h2>{text}</h2>
        {sub && <p>{sub}</p>}
      </div>
    </motion.div>
  )
}

/** Cinematic slideshow (gallery mode) and the full Memory Journey. */
export default function Slideshow() {
  const gallery = useApp((s) => s.gallery)
  const memoryMode = useApp((s) => s.memoryMode)
  const active = memoryMode || (gallery.open && gallery.mode === 'slideshow')
  return <AnimatePresence>{active && <SlideshowInner key={memoryMode ? 'journey' : 'slides'} journey={memoryMode} />}</AnimatePresence>
}

function SlideshowInner({ journey }) {
  const photos = useLibrary((s) => s.photos)
  const seconds = useApp((s) => s.settings.slideSeconds)
  const message = useApp((s) => s.settings.message)
  const [order, setOrder] = useState(() => (journey ? shuffled(photos) : photos))
  const [idx, setIdx] = useState(0)
  const [stage, setStage] = useState(journey ? 'title' : 'photos') // title | photos | end
  const [playing, setPlaying] = useState(true)
  const idle = useIdle(3000)

  // keep the order in sync with deletions / additions
  useEffect(() => {
    setOrder((o) => {
      const ids = new Set(photos.map((p) => p.id))
      const kept = o.filter((p) => ids.has(p.id))
      const added = photos.filter((p) => !kept.some((k) => k.id === p.id))
      return [...kept, ...added]
    })
  }, [photos])

  const close = () => {
    const app = useApp.getState()
    if (journey) {
      app.setMemoryMode(false)
      app.setCinematic(false)
    } else app.closeGallery()
  }

  const next = () => {
    if (stage === 'title') return setStage('photos')
    if (stage === 'end') {
      setOrder(shuffled(photos))
      setIdx(0)
      return setStage(journey ? 'title' : 'photos')
    }
    if (idx + 1 >= order.length) {
      if (journey) return setStage('end')
      return setIdx(0)
    }
    setIdx(idx + 1)
  }
  const prev = () => {
    if (stage !== 'photos') return setStage('photos')
    setIdx((idx - 1 + order.length) % order.length)
  }

  const hold = stage === 'title' ? 5 : stage === 'end' ? 8 : seconds
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(next, hold * 1000)
    return () => clearTimeout(t)
  })

  useEffect(() => {
    const onKey = (e) => {
      if (useApp.getState().lightbox != null) return
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
      else if (e.key === ' ') {
        e.preventDefault()
        setPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!order.length) return null
  const photo = order[Math.min(idx, order.length - 1)]
  const stepKey = `${stage}-${idx}`

  return (
    <motion.div
      className="slideshow"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.4 }}
      onDoubleClick={() => {
        const i = useLibrary.getState().photos.findIndex((p) => p.id === photo.id)
        if (stage === 'photos' && i >= 0) {
          setPlaying(false)
          useApp.getState().setLightbox(i)
        }
      }}
    >
      <AnimatePresence>
        {stage === 'title' && <TitleCard key="title" text="Our memories" sub={message.text} />}
        {stage === 'photos' && <Slide key={photo.id + ':' + idx} photo={photo} seconds={seconds} variant={idx} />}
        {stage === 'end' && <TitleCard key="end" text={message.signature || 'always'} sub={message.text} />}
      </AnimatePresence>

      {playing && (
        <motion.div
          key={stepKey}
          className="slideshow__bar"
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: hold, ease: 'linear' }}
        />
      )}

      <div className="slideshow__controls glass" style={{ opacity: idle ? 0 : 1 }}>
        <button className="icon-btn" onClick={prev} aria-label="Previous">
          <IconChevronL size={18} />
        </button>
        <button className="icon-btn" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>
          {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
        </button>
        <button className="icon-btn" onClick={next} aria-label="Next">
          <IconChevronR size={18} />
        </button>
        <span className="slideshow__count">
          {stage === 'photos' ? `${Math.min(idx, order.length - 1) + 1} / ${order.length}` : journey ? 'memory journey' : ''}
        </span>
        <button className="icon-btn" onClick={close} aria-label="Close slideshow">
          <IconClose size={18} />
        </button>
      </div>
    </motion.div>
  )
}
