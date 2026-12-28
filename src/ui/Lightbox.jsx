import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { photoThumbUrl } from '../lib/sitePhotos'
import { blobUrl } from '../lib/urlCache'
import { useApp } from '../store/useApp'
import { useLibrary } from '../store/useLibrary'
import { IconChevronL, IconChevronR, IconClose } from './Icons'

/** Resolve the full-resolution image for a photo, falling back to its thumbnail while loading. */
export function useOriginal(photo) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!photo) return
    let alive = true
    setUrl(photoThumbUrl(photo))
    if (photo.builtin) return // already full size
    useLibrary
      .getState()
      .getPhotoBlob(photo.id)
      .then((blob) => {
        if (alive && blob) setUrl(blobUrl(`photo:${photo.id}`, blob))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [photo])
  return url
}

export default function Lightbox() {
  const index = useApp((s) => s.lightbox)
  const photos = useLibrary((s) => s.photos)
  const setLightbox = useApp((s) => s.setLightbox)
  const [dir, setDir] = useState(1)
  const start = useRef(null)
  const open = index != null && photos.length > 0
  const i = open ? Math.min(index, photos.length - 1) : 0
  const photo = open ? photos[i] : null
  const url = useOriginal(photo)

  const go = (d) => {
    setDir(d)
    setLightbox((i + d + photos.length) % photos.length)
  }

  useEffect(() => {
    if (!open) return
    // capture phase + stopPropagation: the lightbox owns these keys while it's open
    const onKey = (e) => {
      if (e.key === 'Escape') setLightbox(null)
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else return
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          onClick={(e) => e.target === e.currentTarget && setLightbox(null)}
          onPointerDown={(e) => (start.current = e.clientX)}
          onPointerUp={(e) => {
            if (start.current == null) return
            const dx = e.clientX - start.current
            start.current = null
            if (Math.abs(dx) > 60 && photos.length > 1) go(dx < 0 ? 1 : -1)
          }}
          role="dialog"
          aria-label="Photo viewer"
        >
          <div className="lightbox__stage" onClick={(e) => e.target === e.currentTarget && setLightbox(null)}>
            <AnimatePresence mode="popLayout" custom={dir} initial={false}>
              {url && (
                <motion.img
                  key={photo.id}
                  className="lightbox__img"
                  src={url}
                  alt={photo.name}
                  draggable={false}
                  custom={dir}
                  initial={{ opacity: 0, x: dir * 80, scale: 0.94, filter: 'blur(10px)' }}
                  animate={{ opacity: 1, x: 0, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, x: dir * -80, scale: 0.96, filter: 'blur(8px)' }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
            </AnimatePresence>
          </div>
          {photos.length > 1 && (
            <>
              <button className="lightbox__nav prev glass" onClick={() => go(-1)} aria-label="Previous photo">
                <IconChevronL />
              </button>
              <button className="lightbox__nav next glass" onClick={() => go(1)} aria-label="Next photo">
                <IconChevronR />
              </button>
            </>
          )}
          <button className="lightbox__close round glass" onClick={() => setLightbox(null)} aria-label="Close">
            <IconClose />
          </button>
          <div className="lightbox__count">
            {i + 1} of {photos.length}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
