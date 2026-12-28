import { useState } from 'react'
import { AMBIENTS, setAmbient } from '../audio/ambient'
import { getMood } from '../lib/moods'
import { browserLocation, fetchWeather, geocodeCity } from '../lib/weather'
import { useApp } from '../store/useApp'
import { usePlayer } from '../store/usePlayer'
import { chooseMood } from './actions'
import { IconLocation } from './Icons'
import MoodGrid from './MoodGrid'
import { Panel, Section } from './Panel'

const LOC_KEY = 'moonlit-rose:weather-location'

function Weather() {
  const [state, setState] = useState({ status: 'idle' })
  const [city, setCity] = useState('')

  const run = async (getLoc) => {
    setState({ status: 'loading' })
    try {
      const loc = await getLoc()
      const w = await fetchWeather(loc)
      localStorage.setItem(LOC_KEY, JSON.stringify(loc))
      setState({ status: 'done', w, place: loc.place })
    } catch (e) {
      setState({ status: 'error', message: e.message || 'Weather is unavailable right now' })
    }
  }

  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(LOC_KEY))
    } catch {
      return null
    }
  })()

  const matchAmbience = (w) => {
    const app = useApp.getState()
    app.updateSettings({ ambient: w.ambient })
    setAmbient(w.ambient, app.settings.ambientVolume)
    app.toast(`Ambience set to ${AMBIENTS.find((a) => a.id === w.ambient)?.label.toLowerCase()}`)
  }

  return (
    <div className="weather">
      {state.status === 'done' ? (
        <>
          <div className="weather__now">
            <span className="weather__icon">{state.w.icon}</span>
            <div>
              <div className="weather__label">
                {state.w.label} · {state.w.temp}°
              </div>
              <div className="weather__place">in {state.place}. The sky suggests:</div>
            </div>
          </div>
          <div className="chips">
            {state.w.moods.map((m) => (
              <button key={m} className="chip" style={{ '--c': getMood(m).color }} onClick={() => chooseMood(m)}>
                {getMood(m).emoji} {getMood(m).label}
              </button>
            ))}
            <button className="chip" onClick={() => matchAmbience(state.w)}>
              match ambience
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="row__hint" style={{ marginBottom: 10 }}>
            Let today's weather suggest a mood (optional). Your location is sent only to the free Open-Meteo weather service.
          </div>
          <div className="btn-row">
            <button className="btn sm" onClick={() => run(browserLocation)} disabled={state.status === 'loading'}>
              <IconLocation size={16} /> Use my location
            </button>
            {saved && (
              <button className="btn sm" onClick={() => run(async () => saved)} disabled={state.status === 'loading'}>
                {saved.place === 'your location' ? 'Last location' : saved.place.split(',')[0]}
              </button>
            )}
          </div>
          <form
            className="city-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (city.trim()) run(() => geocodeCity(city.trim()))
            }}
          >
            <input className="text-input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="…or type a city" aria-label="City" />
            <button className="btn sm" type="submit" disabled={!city.trim() || state.status === 'loading'}>
              Go
            </button>
          </form>
          {state.status === 'loading' && (
            <div className="busy">
              <span className="spinner" /> reading the sky…
            </div>
          )}
          {state.status === 'error' && (
            <div className="row__hint" style={{ color: '#ffb3c0', marginTop: 8 }}>
              {state.message}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function MoodPanel() {
  const mood = useApp((s) => s.mood)
  const source = usePlayer((s) => s.queueSource)
  const queueLen = usePlayer((s) => s.queue.length)
  const m = getMood(mood)

  const sourceText = {
    mood: `${queueLen} ${m.label.toLowerCase()} ${queueLen === 1 ? 'song' : 'songs'} in rotation`,
    related: 'borrowing songs from a related mood',
    untagged: 'playing your untagged songs',
    all: 'playing from your whole library',
    library: 'playing from your whole library',
    empty: 'your music library is empty',
  }[source]

  return (
    <Panel title="Mood" sub={mood ? `${m.emoji} ${m.label}: ${m.line}` : 'how does tonight feel?'}>
      {sourceText && <div className="row__hint">{sourceText}</div>}
      <Section label="Choose a feeling">
        <MoodGrid active={mood} onPick={(id) => chooseMood(id)} compact showCounts animate={false} />
        {mood && (
          <button className="chip" style={{ marginTop: 10 }} onClick={() => chooseMood(null)}>
            clear mood · play everything
          </button>
        )}
      </Section>
      <Section label="Weather (optional)">
        <Weather />
      </Section>
    </Panel>
  )
}
