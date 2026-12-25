/** La fiche : ouverte au début de partie ou à la touche, un onglet par question. Uniquement du contenu écrit avant la partie. */
import type { ReactNode } from 'react'
import { championName, imageUrl } from '../../src/app/content.ts'
import { ChampionIcon, SpellKey } from '../../src/components/ChampionIcon.tsx'
import { SpellScope, Txt } from '../../src/components/SpellText.tsx'
import type { ChampionBundle, LearnBundle, SlimKit } from '../../src/data/app-types.ts'
import type { Guide, Matchup } from '../../src/data/schema.ts'
import { ENEMY_SITUATIONS, SITUATION_LABELS } from '../../src/lib/plan.ts'
import type { PlannedItem } from '../../src/lib/plan.ts'
import { comboSteps, damageSplit, headline, skillLevels } from '../advice.ts'
import type { Advice, KnownMatch } from '../advice.ts'
import { SECTIONS } from '../types.ts'
import type { OverlayState } from '../types.ts'
import { BuildBlock, Chevron, Item, Summoner, Tracked } from './Blocks.tsx'
import { currentPage, pagesOf, PER_ENEMY } from './pages.ts'

interface SheetProps {
  match: KnownMatch
  state: OverlayState
  bundle: ChampionBundle
  learn: LearnBundle
  advice: Advice | null
}

export function Sheet({ match, state, bundle, learn, advice }: SheetProps) {
  const { sections, sheetKey, nextKey } = state.settings
  const { section, sheet } = currentPage(match, bundle, state)
  const known = match.kind === 'lane' ? match.lane.map((l) => l.enemy) : match.enemies
  const enemies = sheet ? [sheet.enemy] : known
  const hasSheet = pagesOf(match, bundle, sections).some((p) => p.sheet)
  const none = <Empty>Pas encore de guide.</Empty>
  return (
    <SpellScope me={match.me} enemies={enemies}>
      <div className="fs">
        <header className="fs__head">
          <ChampionIcon id={match.me} size={2} />
          <span className="fs__vs">contre</span>
          {known.map((id) => (
            <span key={id} className={sheet && sheet.enemy !== id ? 'is-off' : undefined}><ChampionIcon id={id} size={match.kind === 'lane' ? 2 : 1.5} /></span>
          ))}
          <h1>{sheet ? championName(sheet.enemy) : match.kind === 'lane' ? known.map(championName).join(' et ') : ''}</h1>
          <kbd>{sheetKey}</kbd>
        </header>
        <nav className="fs__tabs">
          {SECTIONS.filter((s) => sections.includes(s.id) && (match.kind === 'lane' || s.id === 'duel' || !PER_ENEMY.includes(s.id))).map((s) => (
            <span key={s.id} aria-current={s.id === section ? 'page' : undefined}>{s.label}</span>
          ))}
          <kbd>{nextKey}</kbd>
        </nav>
        {match.kind === 'choose' && section === 'duel' && <Empty>Adversaire direct inconnu : {nextKey} pour en changer.</Empty>}
        {!hasSheet && section === undefined && <Empty>Pas de fiche contre {known.map(championName).join(', ')}.</Empty>}
        {section === 'duel' && sheet && <Duel sheet={sheet} kit={bundle.kits[sheet.enemy]} />}
        {section === 'plan' && sheet && <List items={sheet.keys} />}
        {section === 'early' && sheet && <List items={sheet.phases.early} />}
        {section === 'mid' && sheet && <List items={sheet.phases.mid} />}
        {section === 'build' && (advice ? <BuildTab advice={advice} /> : none)}
        {section === 'spells' && (bundle.guide ? <SpellsTab guide={bundle.guide} kit={bundle.kits[match.me]} /> : none)}
        {section === 'team' && <TeamTab match={match} learn={learn} advice={advice} />}
      </div>
    </SpellScope>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="fs__empty">{children}</p>

/** L'idée en blanc, le détail en gris : on peut s'arrêter à la première ligne. */
function Line({ text }: { text: string }) {
  const { head, rest } = headline(text)
  return (
    <div className="fs__line">
      {head && <strong><Txt>{head}</Txt></strong>}
      {rest && <p><Txt>{rest}</Txt></p>}
    </div>
  )
}

function Duel({ sheet, kit }: { sheet: Matchup; kit: SlimKit | undefined }) {
  return (
    <>
      <section className="fs__inline"><h2>À surveiller</h2><Tracked sheet={sheet} kit={kit} /></section>
      <section className="fs__danger"><h2>Danger</h2><Line text={sheet.danger} /></section>
      <section className="fs__go"><h2>Ta fenêtre</h2><Line text={sheet.window} /></section>
    </>
  )
}

const List = ({ items }: { items: readonly string[] }) => (
  <ol className="fs__list">{items.map((text) => <li key={text}><Line text={text} /></li>)}</ol>
)

// ───────────────────────────── build ───────────────────────────────────────

const REASONS = 3

/** Pourquoi un objet n'est pas celui du guide : la situation, et qui la crée. */
function reasonOf(item: PlannedItem) {
  const why = item.why.find((w) => !w.kept)
  return why ? { item: item.name, label: why.rule.when ? SITUATION_LABELS[why.rule.when] : '', enemies: why.enemies, text: why.rule.why } : null
}

function BuildTab({ advice }: { advice: Advice }) {
  const { plan } = advice
  const reasons = [...plan.items, plan.boots].flatMap((item) => reasonOf(item) ?? [])
  const planWhy = plan.build.why.find((w) => !w.kept)
  return (
    <>
      <div className="fs__pair">
        <section><h2>Sorts</h2><span className="ov__row">{plan.summoners.value.map((id) => <Summoner key={id} id={id} />)}</span></section>
        <section><h2>Départ</h2><span className="ov__row">{plan.start.value.items.map((name, i) => <Item key={i} name={name} />)}</span></section>
      </div>
      <section><h2>{plan.build.value.name}</h2><BuildBlock advice={advice} /></section>
      {(planWhy || reasons.length > 0) && (
        <section>
          <h2 className="is-go">Changé pour leur équipe</h2>
          {planWhy && <div className="fs__line"><p><Txt>{planWhy.rule.why}</Txt></p></div>}
          <ul className="fs__why">
            {reasons.slice(0, planWhy ? REASONS - 1 : REASONS).map((r) => (
              <li key={r.item}>
                <Item name={r.item} adapted />
                <div className="fs__line">
                  <strong>{r.item}{r.label && <small>{r.label}</small>}{r.enemies.map((id) => <Face key={id} id={id} />)}</strong>
                  <p><Txt>{r.text}</Txt></p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

// ───────────────────────────── sorts et combos ─────────────────────────────

const COMBOS = 3

function SpellsTab({ guide, kit }: { guide: Guide; kit: SlimKit | undefined }) {
  const levels = skillLevels(guide.skillOrder)
  return (
    <>
      <div className="fs__levels" role="img" aria-label={`Ordre des sorts : ${levels.join(', ')}`}>
        {(['Q', 'W', 'E', 'R'] as const).map((key) => (
          <div key={key}>
            <b>{key}</b>
            {levels.map((l, i) => <span key={i} className={l === key ? 'is-on' : undefined}>{l === key ? i + 1 : ''}</span>)}
          </div>
        ))}
      </div>
      {guide.combos.slice(0, COMBOS).map((c) => (
        <section key={c.name}>
          <h2>{c.name}</h2>
          <span className="fs__combo ov__row--me">
            {comboSteps(c.keys).map((step, i) => (
              <span key={i}>
                {i > 0 && <Chevron />}
                {'spell' in step ? <><SpellKey kit={kit} spellKey={step.spell} size={1.625} />{step.note && <small>{step.note}</small>}</> : <em>{step.text}</em>}
              </span>
            ))}
          </span>
        </section>
      ))}
    </>
  )
}

// ───────────────────────────── leur équipe ─────────────────────────────────

const TRAITS = 5

function TeamTab({ match, learn, advice }: { match: KnownMatch; learn: LearnBundle; advice: Advice | null }) {
  if (!learn.draft || match.enemies.length === 0) return <Empty>Aucun adversaire trouvé pour le moment.</Empty>
  const { physical, magic, mixed } = damageSplit(match.enemies, learn.draft)
  const groups = [
    { label: 'Physique', ids: physical, tone: 'ad' },
    { label: 'Magique', ids: magic, tone: 'ap' },
    { label: 'Mixte', ids: mixed, tone: 'mix' },
  ].filter((g) => g.ids.length > 0)
  const traits = ENEMY_SITUATIONS.filter((s) => s !== 'ad' && s !== 'ap')
    .flatMap((id) => {
      const d = advice?.detected.get(id)
      return d && d.enemies.length > 0 ? [{ id, ...d }] : []
    })
    .toSorted((a, b) => Number(b.on) - Number(a.on))
    .slice(0, TRAITS)
  return (
    <>
      <section>
        <h2>Leurs dégâts</h2>
        <div className="fs__split">
          {groups.map((g) => (
            <div key={g.label} className={`is-${g.tone}`} style={{ flexGrow: g.ids.length }}>
              <i />
              <span className="fs__faces">{g.ids.map((id) => <Face key={id} id={id} size={1.75} />)}</span>
              <small>{g.label}</small>
            </div>
          ))}
        </div>
      </section>
      {traits.length > 0 && (
        <section>
          <h2>À prendre en compte</h2>
          <dl className="fs__traits">
            {traits.map(({ id, on, enemies }) => (
              <div key={id} className={on ? 'is-on' : undefined}>
                <dt>{SITUATION_LABELS[id]}</dt>
                <dd className="fs__faces">{enemies.map((e) => <Face key={e} id={e} />)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  )
}

const Face = ({ id, size = 1.25 }: { id: string; size?: number }) =>
  imageUrl('champions', id) ? <ChampionIcon id={id} size={size} label={championName(id)} /> : <span>{championName(id)}</span>
