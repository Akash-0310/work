import { AMBIENTS } from '../audio/ambient'
import { SCENES } from '../scene/scenes/catalog'
import { useApp } from '../store/useApp'
import { Panel, Section } from './Panel'

/** Picks which 3D world is showing. Reads everything from scene/scenes/catalog.js. */
export function ScenePicker({ onPick }) {
  const current = useApp((s) => s.settings.scene)
  return (
    <div className="worlds">
      {SCENES.map((w) => {
        const sound = AMBIENTS.find((a) => a.id === w.ambient)
        const active = current === w.id
        return (
          <button
            key={w.id}
            className={`world ${active ? 'is-active' : ''}`}
            aria-pressed={active}
            onClick={() => {
              if (!active) useApp.getState().setScene(w.id)
              onPick?.(w)
            }}
          >
            <span className="world__icon">{w.icon}</span>
            <span className="world__text">
              <span className="world__name">{w.label}</span>
              <span className="world__desc">{w.line}</span>
              {sound && (
                <span className="world__sound">
                  {sound.icon} with {sound.label.toLowerCase()}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export default function ScenesPanel() {
  return (
    <Panel title="Worlds" sub="where shall we spend tonight?">
      <Section label="Choose a world">
        <ScenePicker onPick={() => useApp.getState().closePanel()} />
      </Section>
      <div className="row__hint">Your music keeps playing while the world changes. More worlds are on the way.</div>
    </Panel>
  )
}
