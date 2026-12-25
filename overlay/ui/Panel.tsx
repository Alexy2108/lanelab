/** Le panneau posé sur le jeu : uniquement du contenu de LaneLab, écrit avant la partie. */
import type { ReactNode } from 'react'
import { championName, findItem, imageUrl, useBundle, useLearn } from '../../src/app/content.ts'
import { ChampionIcon, GameIcon, ItemLabel, SummonerLabel } from '../../src/components/ChampionIcon.tsx'
import { SpellScope, Txt } from '../../src/components/SpellText.tsx'
import type { ChampionBundle, LearnBundle } from '../../src/data/app-types.ts'
import type { Guide, Matchup } from '../../src/data/schema.ts'
import { findSheet } from '../../src/lib/lane.ts'
import { ENEMY_SITUATIONS, SITUATION_LABELS } from '../../src/lib/plan.ts'
import type { PlannedItem } from '../../src/lib/plan.ts'
import { adviceFor, damageSplit, skillLevels } from '../advice.ts'
import type { Advice, KnownMatch } from '../advice.ts'
import { SECTIONS } from '../types.ts'
import type { OverlayState, SectionId } from '../types.ts'
import { useOverlay } from './bridge.ts'

type Page = { section: SectionId; sheet?: Matchup }

const PER_ENEMY: readonly SectionId[] = ['keys', 'early', 'mid']

/** Pages dans l'ordre de défilement. Celles qui parlent d'un adversaire existent une fois par fiche. */
function pagesOf(match: KnownMatch, bundle: ChampionBundle, sections: readonly SectionId[]): Page[] {
  const sheets =
    match.kind === 'lane'
      ? match.lane.map((entry) => findSheet(bundle, entry)).filter((s) => s !== undefined)
      : match.enemies.flatMap((enemy) => bundle.sheets.filter((s) => s.enemy === enemy))
  // Adversaire direct inconnu : une seule page par adversaire, pour le trouver vite.
  return sections
    .filter((s) => match.kind === 'lane' || s === 'keys' || !PER_ENEMY.includes(s))
    .flatMap((section): Page[] => (PER_ENEMY.includes(section) ? sheets.map((sheet) => ({ section, sheet })) : [{ section }]))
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

const Note = ({ children }: { children: ReactNode }) => <p className="ov__note">{children}</p>

function Body({ state }: { state: OverlayState }) {
  const { match } = state
  if (!match) return <Note>LaneLab cherche ton matchup…</Note>
  if (match.kind === 'notMine') return <Note>Pas de fiches LaneLab pour {match.champion}.</Note>
  return <Known match={match} state={state} />
}

function Known({ match, state }: { match: KnownMatch; state: OverlayState }) {
  const { data: bundle } = useBundle(match.me)
  const { data: learn } = useLearn()
  if (!bundle || !learn) return <Note>Chargement de la fiche…</Note>
  const advice = adviceFor(match, bundle, learn.draft)
  if (state.view === 'mini') return <Mini guide={bundle.guide} advice={advice} toggleKey={state.settings.toggleKey} />
  return <Full match={match} state={state} bundle={bundle} learn={learn} advice={advice} />
}

// ───────────────────────────── barre mini ──────────────────────────────────

function Mini({ guide, advice, toggleKey }: { guide: Guide | null; advice: Advice | null; toggleKey: string }) {
  if (!guide || !advice) return <Note>{toggleKey} pour cacher.</Note>
  const { plan } = advice
  return (
    <div className="ov__mini">
      <MaxOrder guide={guide} />
      <span className="ov__icons">
        {[...plan.items.slice(0, 3).map((i) => i.name), plan.boots.name].map((name) => (
          <GameIcon key={name} kind="items" id={findItem(name)?.id} />
        ))}
      </span>
      <span className="ov__minikey"><kbd>{toggleKey}</kbd></span>
    </div>
  )
}

function MaxOrder({ guide }: { guide: Guide }) {
  return (
    <span className="ov__max">
      {guide.skillOrder.max.map((key, i) => (
        <span key={key}>
          {i > 0 && <span className="ov__sep"> › </span>}
          <kbd className="sp__key">{key}</kbd>
        </span>
      ))}
    </span>
  )
}

// ───────────────────────────── panneau entier ──────────────────────────────

function Full({ match, state, bundle, learn, advice }: { match: KnownMatch; state: OverlayState; bundle: ChampionBundle; learn: LearnBundle; advice: Advice | null }) {
  const { sections, toggleKey, nextKey, previousKey } = state.settings
  const pages = pagesOf(match, bundle, sections)
  const index = pages.length > 0 ? ((state.page % pages.length) + pages.length) % pages.length : 0
  const page = pages[index]
  const label = SECTIONS.find((s) => s.id === page?.section)?.label
  const enemy = page?.sheet?.enemy
  const names = (match.kind === 'lane' ? match.lane.map((l) => l.enemy) : match.enemies).map(championName)
  const noSheet = !pages.some((p) => p.sheet)
  return (
    <SpellScope me={match.me} enemies={enemy ? [enemy] : match.enemies}>
      <header className="ov__head">
        <ChampionIcon id={match.me} size={1.75} />
        {enemy ? (
          <>
            <span className="ov__vs">contre</span>
            <ChampionIcon id={enemy} size={1.75} />
            <h1>{championName(enemy)}</h1>
            <span className="ov__view">{label}</span>
          </>
        ) : (
          <h1>{label ?? championName(match.me)}</h1>
        )}
      </header>
      {match.kind === 'choose' && page?.section === 'keys' && <p className="ov__hint">Adversaire direct inconnu : {nextKey} pour en changer.</p>}
      {noSheet && index === 0 && (
        <Note>{names.length > 0 ? `Pas de fiche ${championName(match.me)} contre ${names.join(', ')}.` : 'Aucun adversaire trouvé pour le moment.'}</Note>
      )}
      {page?.section === 'keys' && page.sheet && <Keys sheet={page.sheet} />}
      {page?.section === 'early' && page.sheet && <List items={page.sheet.phases.early} />}
      {page?.section === 'mid' && page.sheet && <List items={page.sheet.phases.mid} />}
      {page?.section === 'build' && (advice ? <BuildView advice={advice} /> : <Note>Pas encore de guide.</Note>)}
      {page?.section === 'spells' && (bundle.guide ? <Spells guide={bundle.guide} /> : <Note>Pas encore de guide.</Note>)}
      {page?.section === 'team' && <Team match={match} learn={learn} advice={advice} />}
      <footer className="ov__foot">
        <span><kbd>{toggleKey}</kbd> {state.settings.mini ? 'réduire' : 'cacher'}</span>
        {pages.length > 1 && (
          <span><kbd>{previousKey}</kbd> <kbd>{nextKey}</kbd> changer de page ({index + 1}/{pages.length})</span>
        )}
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

// ───────────────────────────── build ───────────────────────────────────────

const REASONS = 3

/** Pourquoi un objet n'est pas celui du guide : la situation, et qui la crée. */
function reasonOf(item: PlannedItem): { label: string; text: string } | null {
  const why = item.why.find((w) => !w.kept)
  if (!why) return null
  const names = why.enemies.map(championName).join(', ')
  const label = why.rule.when ? SITUATION_LABELS[why.rule.when] : ''
  return { label: [label, names].filter(Boolean).join(' · '), text: why.rule.why }
}

function BuildView({ advice: { plan } }: { advice: Advice }) {
  const all = [...plan.items, plan.boots]
  const reasons = all.flatMap((item) => {
    const reason = reasonOf(item)
    return reason ? [{ item: item.name, ...reason }] : []
  })
  const planWhy = plan.build.why.find((w) => !w.kept)
  const { situational } = plan.build.value
  const options = situational.filter((s) => !all.some((i) => i.name === s.item)).slice(0, 2)
  return (
    <>
      <dl className="ov__rows">
        <dt>Sorts</dt>
        <dd>{plan.summoners.value.map((id) => <SummonerLabel key={id} id={id} />)}</dd>
        <dt>Départ</dt>
        <dd>{plan.start.value.items.map((name, i) => <ItemLabel key={i} name={name} />)}</dd>
        <dt>Bottes</dt>
        <dd><ItemLabel name={plan.boots.name} /></dd>
      </dl>
      <p className="ov__sub">{plan.build.value.name}, dans l’ordre</p>
      <ol className="ov__build">
        {plan.items.map((item, i) => (
          <li key={item.name} className={reasonOf(item) ? 'is-new' : undefined}>
            <span className="num">{i + 1}</span>
            <ItemLabel name={item.name} />
          </li>
        ))}
      </ol>
      {(planWhy || reasons.length > 0) && (
        <div className="ov__reasons">
          <p className="ov__sub">Adapté à leur équipe</p>
          {planWhy && <p><Txt>{planWhy.rule.why}</Txt></p>}
          {reasons.slice(0, planWhy ? REASONS - 1 : REASONS).map((r) => (
            <p key={r.item}><strong>{r.item}</strong> ({r.label}) : <Txt>{r.text}</Txt></p>
          ))}
        </div>
      )}
      {reasons.length === 0 && !planWhy && options.length > 0 && (
        <div className="ov__reasons">
          <p className="ov__sub">Autres choix</p>
          {options.map((s) => <p key={s.item}><strong>{s.item}</strong> : <Txt>{s.when}</Txt></p>)}
        </div>
      )}
    </>
  )
}

// ───────────────────────────── sorts et combos ─────────────────────────────

const COMBOS = 4

function Spells({ guide }: { guide: Guide }) {
  const levels = skillLevels(guide.skillOrder)
  return (
    <>
      <p className="ov__line">Priorité <MaxOrder guide={guide} /></p>
      <div className="ov__levels" role="img" aria-label={`Ordre des sorts : ${levels.join(', ')}`}>
        {(['Q', 'W', 'E', 'R'] as const).map((key) => (
          <div key={key}>
            <b>{key}</b>
            {levels.map((l, i) => <span key={i} className={l === key ? 'is-on' : undefined}>{l === key ? i + 1 : ''}</span>)}
          </div>
        ))}
      </div>
      <p className="ov__sub">Combos</p>
      <ul className="ov__combos">
        {guide.combos.slice(0, COMBOS).map((c) => (
          <li key={c.name}>
            <strong>{c.name}</strong>
            <span>{c.keys}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

// ───────────────────────────── leur équipe ─────────────────────────────────

function Team({ match, learn, advice }: { match: KnownMatch; learn: LearnBundle; advice: Advice | null }) {
  if (!learn.draft || match.enemies.length === 0) return <Note>Aucun adversaire trouvé pour le moment.</Note>
  const { physical, magic, mixed } = damageSplit(match.enemies, learn.draft)
  const groups = [
    { label: 'Physique', ids: physical, tone: 'ad' },
    { label: 'Magique', ids: magic, tone: 'ap' },
    { label: 'Mixte', ids: mixed, tone: 'mix' },
  ].filter((g) => g.ids.length > 0)
  const found = ENEMY_SITUATIONS.filter((s) => s !== 'ad' && s !== 'ap').flatMap((s) => {
    const d = advice?.detected.get(s)
    return d && d.enemies.length > 0 ? [{ id: s, ...d }] : []
  })
  return (
    <>
      <div className="ov__split">
        {groups.map((g) => (
          <div key={g.label} className={`ov__dmg ov__dmg--${g.tone}`} style={{ flexGrow: g.ids.length }}>
            <span>{g.label} {g.ids.length}</span>
            <span className="ov__faces">{g.ids.map((id) => <ChampionIcon key={id} id={id} size={1.5} />)}</span>
          </div>
        ))}
      </div>
      <dl className="ov__rows">
        {found.map(({ id, on, enemies }) => (
          <div key={id} className={on ? 'is-on' : undefined}>
            <dt>{SITUATION_LABELS[id]}</dt>
            <dd>{enemies.map((e) => <Face key={e} id={e} />)}</dd>
          </div>
        ))}
      </dl>
      {found.some((f) => f.on) && <p className="ov__hint">En vert : assez marqué pour compter dans ton build.</p>}
    </>
  )
}

const Face = ({ id }: { id: string }) => (imageUrl('champions', id) ? <ChampionIcon id={id} size={1.5} label={championName(id)} /> : <span>{championName(id)}</span>)
