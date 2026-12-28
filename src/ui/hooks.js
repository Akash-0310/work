import { useEffect, useState } from 'react'
import { blobUrl } from '../lib/urlCache'

/** true after `ms` without pointer / key activity. */
export function useIdle(ms = 4000) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let t
    const wake = () => {
      setIdle(false)
      clearTimeout(t)
      t = setTimeout(() => setIdle(true), ms)
    }
    wake()
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    return () => {
      clearTimeout(t)
      evs.forEach((e) => window.removeEventListener(e, wake))
    }
  }, [ms])
  return idle
}

export const useBlobUrl = (key, blob) => (blob ? blobUrl(key, blob) : null)

export function useMediaQuery(q) {
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [q])
  return m
}
