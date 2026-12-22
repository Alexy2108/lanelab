/** L'essentiel d'une fiche : ce qui doit se lire en 20 secondes. */
import { useState } from 'react'
import { useReveal } from '../../app/motion.ts'
import { ItemLabel, SummonerLabel } from '../../components/ChampionIcon.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Txt } from '../../components/SpellText.tsx'
import { Dialog } from '../../components/ui.tsx'
import type { Guide, Matchup } from '../../data/schema.ts'
import { runeVariant } from '../../lib/format.ts'
import { RunePageView } from './RunePage.tsx'

export function Verdict({ sheet }: { sheet: Matchup }) {
  return (
    <p className="verdict">
      <Txt>{sheet.verdict}</Txt>
    </p>
  )
}

export function Keys({ keys }: { keys: readonly string[] }) {
  return (
    <ol className="keys">
      {keys.map((text, i) => (
        <li key={i}>
          <span className="keys__n num" aria-hidden="true">
            {i + 1}
          </span>
          <span>
            <Txt>{text}</Txt>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** « Danger » et « Ta fenêtre » : à leur arrivée à l'écran, le trait de couleur se trace et l'icône réagit. */
export function Callouts({ sheet }: { sheet: Matchup }) {
  const danger = useReveal<HTMLDivElement>()
  const go = useReveal<HTMLDivElement>()
  return (
    <div className="callouts">
      <div className="callout callout--danger" ref={danger}>
        <p className="callout__label">
          <Icon name="alert" size={1} />
          Danger
        </p>
        <p>
          <Txt>{sheet.danger}</Txt>
        </p>
      </div>
      <div className="callout callout--go" ref={go}>
        <p className="callout__label">
          <Icon name="target" size={1} />
          Ta fenêtre
        </p>
        <p>
          <Txt>{sheet.window}</Txt>
        </p>
      </div>
    </div>
  )
}

/** Note d'ajustement, précédée du nom de l'adversaire quand la lane en a deux. */
export interface SetupNote {
  label?: string
  text: string
}

interface SetupStripProps {
  sheet: Matchup
  guide: Guide | null
  /** En botlane : les notes des deux fiches, à la place de celles de `sheet`. */
  notes?: { runes: SetupNote[]; build: SetupNote[] }
}

function Notes({ notes }: { notes: SetupNote[] }) {
  return notes.map((note, i) => (
    <p className="setup__note" key={i}>
      {note.label && <strong>{note.label} : </strong>}
      <Txt>{note.text}</Txt>
    </p>
  ))
}

/** Runes, sorts d'invocateur, départ et build : les ids de la fiche sont résolus dans le guide. */
export function SetupStrip({ sheet, guide, notes }: SetupStripProps) {
  const [runesOpen, setRunesOpen] = useState(false)
  const page = guide?.runePages.find((p) => p.id === sheet.setup.runes)
  const start = guide?.starts.find((s) => s.id === sheet.setup.start)
  const build = guide?.builds.find((b) => b.id === sheet.setup.build)
  const runesNotes = notes?.runes ?? (sheet.setup.runesNote ? [{ text: sheet.setup.runesNote }] : [])
  const buildNotes = notes?.build ?? (sheet.setup.buildNote ? [{ text: sheet.setup.buildNote }] : [])

  return (
    <dl className="setup">
      {page && (
        <div className="setup__row">
          <dt>Runes</dt>
          <dd>
            <button type="button" className="setup__runes" onClick={() => setRunesOpen(true)} aria-haspopup="dialog">
              <span>
                <strong>{page.keystone}</strong>
                {runeVariant(page) && <span className="muted"> · {runeVariant(page)}</span>}
                <span className="setup__sub">
                  {page.primaryTree} + {page.secondaryTree}
                </span>
              </span>
              <Icon name="chevronRight" size={1} />
            </button>
            <Notes notes={runesNotes} />
            <Dialog open={runesOpen} onClose={() => setRunesOpen(false)} title={`Runes : ${page.name}`}>
              <RunePageView page={page} note={runesNotes.map((n) => n.text).join(' ') || undefined} />
            </Dialog>
          </dd>
        </div>
      )}
      <div className="setup__row">
        <dt>Sorts</dt>
        <dd className="setup__inline">
          <SummonerLabel id={sheet.setup.summoners[0]} />
          <span className="setup__inline">
            <span className="setup__plus" aria-hidden="true">
              +
            </span>
            <SummonerLabel id={sheet.setup.summoners[1]} />
          </span>
        </dd>
      </div>
      {start && (
        <div className="setup__row">
          <dt>Départ</dt>
          <dd className="setup__inline">
            {start.items.map((item, i) => (
              <span className="setup__inline" key={i}>
                {i > 0 && (
                  <span className="setup__plus" aria-hidden="true">
                    +
                  </span>
                )}
                <ItemLabel name={item} />
              </span>
            ))}
          </dd>
        </div>
      )}
      {build && (
        <div className="setup__row">
          <dt>Build</dt>
          <dd>
            <ol className="setup__build" aria-label={`Build ${build.name}`}>
              {build.core.map((item, i) => (
                <li key={i}>
                  <span className="setup__step num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <ItemLabel name={item} />
                </li>
              ))}
            </ol>
            <p className="setup__sub">
              Bottes : <ItemLabel name={build.boots} />
            </p>
            <Notes notes={buildNotes} />
          </dd>
        </div>
      )}
    </dl>
  )
}
