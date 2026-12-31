// The New Year card: a countdown in stars, and a sealed letter that opens at midnight.
import { useCallback, useEffect, useRef, useState } from 'react'
import { msLeft, syncClock } from './clock'
import { DOGS, nextDog } from './dogs'
import { createSky } from './sky'

const secondsLeft = () => Math.ceil(msLeft() / 1000)

function useSecondsLeft() {
  const [left, setLeft] = useState(null) // null until the server has told us the time
  useEffect(() => {
    let timer
    let alive = true
    const tick = () => {
      clearTimeout(timer)
      if (!alive) return
      const ms = msLeft()
      setLeft(Math.ceil(ms / 1000))
      if (ms > 0) timer = setTimeout(tick, (ms % 1000) + 5 || 1000)
    }
    const sync = () => syncClock().then(tick)
    const back = () => document.visibilityState === 'visible' && sync()
    Promise.race([syncClock(), new Promise((r) => setTimeout(r, 2500))]).then(tick)
    document.addEventListener('visibilitychange', back)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
  return left
}

function spell(left) {
  const h = Math.floor(left / 3600)
  const m = Math.floor(left / 60) % 60
  const parts = [h && `${h}h`, (h || m) && `${m}m`, `${left % 60}s`]
  return parts.filter(Boolean).join(' ')
}

// Rendered from scanned paper, in layers, so that it can open. See public/envelope/CREDIT.txt
function Envelope() {
  const layer = (name) => `/envelope/${name}.webp`
  return (
    <span className="env" aria-hidden>
      <img className="env__back" src={layer('back')} alt="" />
      <img className="env__sheet" src={layer('sheet')} alt="" />
      <img className="env__front" src={layer('front')} alt="" />
      <span className="env__flap">
        <img src={layer('flap')} alt="" />
        <img src={layer('flap-inside')} alt="" />
      </span>
      <img className="env__seal" src={layer('seal')} alt="" />
    </span>
  )
}

export default function Midnight() {
  const left = useSecondsLeft()
  const canvas = useRef()
  const stage = useRef()
  const sky = useRef()
  const dialog = useRef()
  const [fontsReady, setFontsReady] = useState(false)
  const [dog, setDog] = useState(null)
  const [tries, setTries] = useState(0)
  const [opening, setOpening] = useState(false)
  const [Letter, setLetter] = useState(null)
  const open = left === 0

  useEffect(() => {
    let alive = true
    const go = () => alive && setFontsReady(true)
    Promise.race([
      Promise.all([document.fonts.load('600 40px Inter', '0'), document.fonts.load('italic 19px "Cormorant Garamond"', 'h')]),
      new Promise((r) => setTimeout(r, 3000)),
    ]).then(go, go)
    return () => {
      alive = false
    }
  }, [])

  const ready = fontsReady && left !== null
  useEffect(() => {
    if (!ready) return
    sky.current = createSky(canvas.current, stage.current)
    // have the dogs waiting, so they pop up at once
    const t = setTimeout(() => DOGS.forEach((d) => (new Image().src = d.src)), 1500)
    return () => {
      clearTimeout(t)
      sky.current.stop()
    }
  }, [ready])
  useEffect(() => {
    if (ready) sky.current.set(left)
  }, [ready, left])

  useEffect(() => {
    if (dog && !open) dialog.current?.showModal()
  }, [dog, open])
  useEffect(() => {
    if (open) dialog.current?.close() // it is time: the dog steps aside
  }, [open])

  const onLetter = useCallback(() => {
    if (secondsLeft() > 0) {
      setTries((n) => n + 1)
      setDog(nextDog())
      return
    }
    setOpening(true)
    const shown = new Promise((r) => setTimeout(r, 1500))
    import('./Letter').then(
      async (m) => {
        await Promise.all([shown, m.ready])
        setLetter(() => m.default)
      },
      () => {
        // the site was updated while this page sat open: fetch the new one
        const again = Number(sessionStorage.getItem('letter-retry') || 0)
        setOpening(false)
        if (again < 2) {
          sessionStorage.setItem('letter-retry', again + 1)
          location.reload()
        }
      },
    )
  }, [])

  return (
    <main className={`night ${open ? 'is-open' : ''} ${opening ? 'is-opening' : ''}`}>
      <canvas ref={canvas} aria-hidden />
      <header>
        <h1>{open ? 'Happy New Year' : 'A letter for you'}</h1>
        <p>{open ? "It's midnight. It's yours now." : 'It opens when the year does.'}</p>
      </header>
      <div className="stage" ref={stage} role="timer" aria-label={left ? `${spell(left)} until midnight` : '2027'} />
      <button className="open" onClick={onLetter} disabled={left === null || opening}>
        <span className={tries ? `shake shake--${tries % 2}` : ''}>
          <Envelope />
        </span>
        <span className="open__label">Open letter</span>
      </button>

      <dialog
        ref={dialog}
        className="dog"
        onClose={() => setDog(null)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        aria-label="Not yet"
      >
        {dog && (
          <div className="dog__card">
            <img src={dog.src} alt="A dog, unimpressed that you tried" width="640" height="640" />
            <p className="dog__line">{dog.line}</p>
            <p className="dog__wait">You need to wait until midnight: {spell(left || 0)} to go.</p>
            <button onClick={() => dialog.current.close()}>Okay, I'll wait</button>
          </div>
        )}
      </dialog>

      {Letter && (
        <div className="reading">
          <Letter
            onClose={() => {
              setLetter(null)
              setOpening(false)
            }}
          />
        </div>
      )}
    </main>
  )
}
