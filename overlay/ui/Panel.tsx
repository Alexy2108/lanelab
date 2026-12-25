/** Le panneau posé sur le jeu : uniquement du texte de fiche, écrit avant la partie. */
import { championName, useBundle } from '../../src/app/content.ts'
import { ChampionIcon } from '../../src/components/ChampionIcon.tsx'
import { SpellScope, Txt } from '../../src/components/SpellText.tsx'
import type { ChampionBundle } from '../../src/data/app-types.ts'
import type { Matchup } from '../../src/data/schema.ts'
import { findSheet } from '../../src/lib/lane.ts'
import type { Match, OverlayState } from '../types.ts'
import { useOverlay } from './bridge.ts'

type Page = { enemy: string; sheet: Matchup; view: 'keys' | 'early' }

/** Pages dans l'ordre de la touche « suivant » : l'essentiel de chaque adversaire, puis le début de lane. */
function pagesOf(match: Extract<Match, { me: string }>, bundle: ChampionBundle): Page[] {
  const sheets =
    match.kind === 'lane'
      ? match.lane.map((entry) => findSheet(bundle, entry))
      : match.enemies.flatMap((enemy) => bundle.sheets.filter((s) => s.enemy === enemy))
  const found = sheets.filter((s) => s !== undefined)
  const page = (view: Page['view']) => found.map((sheet): Page => ({ enemy: sheet.enemy, sheet, view }))
  return match.kind === 'lane' ? [...page('keys'), ...page('early')] : page('keys')
}

export function Panel() {
  const state = useOverlay()
  if (!state || state.phase === 'idle') return null
  const { vertical, scale, opacity } = state.settings
  return (
    <div className="ov" style={{ opacity: opacity / 100 }}>
      <div style={{ flexGrow: vertical }} />
      <section className="ov__card" style={{ zoom: scale / 100 }}>
        <Body state={state} />
      </section>
      <div style={{ flexGrow: 100 - vertical }} />
    </div>
  )
}

function Body({ state }: { state: OverlayState }) {
  const { match } = state
  if (!match) return <p className="ov__note">LaneLab cherche ton matchup…</p>
  if (match.kind === 'notMine') return <p className="ov__note">Pas de fiches LaneLab pour {match.champion}.</p>
  return <Sheets match={match} state={state} />
}

function Sheets({ match, state }: { match: Extract<Match, { me: string }>; state: OverlayState }) {
  const { data: bundle } = useBundle(match.me)
  if (!bundle) return <p className="ov__note">Chargement de la fiche…</p>
  const pages = pagesOf(match, bundle)
  const page = pages[state.page % Math.max(1, pages.length)]
  const { toggleKey, nextKey } = state.settings
  if (!page) {
    const names = (match.kind === 'lane' ? match.lane.map((l) => l.enemy) : match.enemies).map(championName)
    return <p className="ov__note">{names.length > 0 ? `Pas de fiche ${championName(match.me)} contre ${names.join(', ')}.` : 'Aucun adversaire trouvé pour le moment.'}</p>
  }
  return (
    <SpellScope me={match.me} enemies={[page.enemy]}>
      <header className="ov__head">
        <ChampionIcon id={match.me} size={1.75} />
        <span className="ov__vs">contre</span>
        <ChampionIcon id={page.enemy} size={1.75} />
        <h1>{championName(page.enemy)}</h1>
        <span className="ov__view">{page.view === 'early' ? 'Début de lane' : 'L’essentiel'}</span>
      </header>
      {match.kind === 'choose' && <p className="ov__hint">Adversaire direct inconnu : {nextKey} pour en changer.</p>}
      {page.view === 'keys' ? <Keys sheet={page.sheet} /> : <List items={page.sheet.phases.early} />}
      <footer className="ov__foot">
        <span><kbd>{toggleKey}</kbd> cacher</span>
        {pages.length > 1 && <span><kbd>{nextKey}</kbd> page suivante ({(state.page % pages.length) + 1}/{pages.length})</span>}
      </footer>
    </SpellScope>
  )
}

function List({ items }: { items: readonly string[] }) {
  return (
    <ol className="gkeys">
      {items.map((text, i) => (
        <li key={i}>
          <span className="gkeys__n num" aria-hidden="true">{i + 1}</span>
          <span><Txt>{text}</Txt></span>
        </li>
      ))}
    </ol>
  )
}

function Keys({ sheet }: { sheet: Matchup }) {
  return (
    <>
      <List items={sheet.keys} />
      <div className="gcall gcall--danger">
        <p className="gcall__label">Danger</p>
        <p><Txt>{sheet.danger}</Txt></p>
      </div>
      <div className="gcall gcall--go">
        <p className="gcall__label">Ta fenêtre</p>
        <p><Txt>{sheet.window}</Txt></p>
      </div>
    </>
  )
}
