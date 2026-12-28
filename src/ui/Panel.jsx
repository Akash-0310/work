import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store/useApp'
import { useMediaQuery } from './hooks'
import { IconClose, IconUpload } from './Icons'

export function Panel({ title, sub, children }) {
  const close = useApp((s) => s.closePanel)
  const mobile = useMediaQuery('(max-width: 760px)')
  return (
    <motion.aside
      className="panel glass"
      initial={mobile ? { y: '100%', opacity: 0.6 } : { x: 40, opacity: 0 }}
      animate={mobile ? { y: 0, opacity: 1 } : { x: 0, opacity: 1 }}
      exit={mobile ? { y: '100%', opacity: 0.6 } : { x: 40, opacity: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      role="dialog"
      aria-label={title}
    >
      <header className="panel__head">
        <div>
          <h2 className="panel__title">{title}</h2>
          {sub && <p className="panel__sub">{sub}</p>}
        </div>
        <button className="icon-btn" onClick={close} aria-label="Close panel">
          <IconClose />
        </button>
      </header>
      <div className="panel__body">{children}</div>
    </motion.aside>
  )
}

export function Section({ label, aside, children }) {
  return (
    <section className="section">
      <h3 className="section__label">
        <span>{label}</span>
        {aside}
      </h3>
      {children}
    </section>
  )
}

export function Dropzone({ accept, title, meta, onFiles, busy, busyLabel }) {
  const input = useRef()
  const [over, setOver] = useState(false)
  return (
    <div
      className={`dropzone ${over ? 'is-over' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current.click()}
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        window.dispatchEvent(new Event('mr:dropdone'))
        if (e.dataTransfer.files?.length) onFiles(e.dataTransfer.files)
      }}
    >
      <div className="dropzone__icon">
        <IconUpload />
      </div>
      <div className="dropzone__title">{title}</div>
      <div className="dropzone__meta">{meta}</div>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files)
          e.target.value = ''
        }}
      />
      {busy > 0 && (
        <div className="busy">
          <span className="spinner" /> {busyLabel}
        </div>
      )}
    </div>
  )
}

export function Switch({ on, onChange, label }) {
  return (
    <button className={`switch ${on ? 'is-on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
  )
}

export function Range({ value, min = 0, max = 1, step = 0.01, onChange, label }) {
  const p = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      style={{ '--p': `${p}%` }}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  )
}

/** Close the open panel with Escape. */
export function usePanelEscape() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && useApp.getState().panel) useApp.getState().closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
