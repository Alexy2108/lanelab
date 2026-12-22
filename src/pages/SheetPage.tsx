/** Fiche de matchup (mid) et vue de lane (botlane : ADC adverse, support adverse, ou les deux). */
import { useEffect, useMemo, useRef, useState } from 'react'
import { championName, findSource, isMine, knownChampion, useBundle } from '../app/content.ts'
import { Link } from '../components/Link.tsx'
import { useWide } from '../app/hooks.ts'
import { buzz, HAPTIC, useScrolledPast, useStagger } from '../app/motion.ts'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import { GoalBar } from '../components/Goal.tsx'
import { SpellScope } from '../components/SpellText.tsx'
import { RevisionButton } from '../components/Revision.tsx'
import { PatchLabel } from '../components/Patch.tsx'
import { GuardBanner } from '../components/Guard.tsx'
import { Page } from '../components/Shell.tsx'
import { TrapNote } from '../components/Trap.tsx'
import { findTrap } from '../app/personal.ts'
import { DifficultyMark, DifficultyPill, DraftBadge, EmptyState, IconButton, LoadError, SheetSkeleton } from '../components/ui.tsx'
import type { ChampionBundle, SlimKit } from '../data/app-types.ts'
import type { EnemyRole, Guide, Matchup } from '../data/schema.ts'
import { formatInt, formatPercent } from '../lib/format.ts'
import { buildRoute, enemiesOf, findSheet, gameRoute } from '../lib/lane.ts'
import type { LaneEntry } from '../lib/lane.ts'
import { isFavorite, liveGames, matchupKey, recordsByMatchup, toggleFavorite, touchRecent } from '../lib/state.ts'
import { NotFoundPage } from './NotFound.tsx'
import { Detail } from './sheet/Detail.tsx'
import { Callouts, Keys, SetupStrip, Verdict } from './sheet/Essentials.tsx'
import type { SetupNote } from './sheet/Essentials.tsx'
import { NotesPanel } from './sheet/Notes.tsx'
import { ResultPanel } from './sheet/Result.tsx'
import { SheetErrors } from './sheet/SheetErrors.tsx'

const ROLE_LABEL: Record<EnemyRole, string> = { mid: 'Mid adverse', adc: 'ADC adverse', support: 'Support adverse' }

export function SheetPage({ me, lane }: { me: string; lane: LaneEntry[] }) {
  const { data: bundle, error } = useBundle(me)
  const wide = useWide()
  // Mobile : quand l'en-tête de la fiche a défilé, la barre du haut le résume.
  const [headRef, scrolled] = useScrolledPast<HTMLDivElement>()
  const valid = isMine(me) && lane.length > 0 && lane.every((l) => knownChampion(l.enemy))
  const laneKey = lane.map((l) => `${l.role}/${l.enemy}`).join('+')

  // Les fiches ouvertes alimentent « Récents » sur l'accueil.
  useEffect(() => {
    if (!bundle || !valid) return
    for (const entry of lane) if (findSheet(bundle, entry)) act((s, now) => touchRecent(s, matchupKey(me, entry.role, entry.enemy), now))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle, me, laneKey, valid])

  if (!valid) return <NotFoundPage />

  const meName = championName(me)
  const enemyNames = lane.map((l) => championName(l.enemy)).join(' + ')
  const enemies = enemiesOf(lane)

  const copyLink = async () => {
    const url = location.href
    try {
      await navigator.clipboard.writeText(url)
      toast('Lien copié')
    } catch {
      toast('Copie impossible ici')
    }
  }

  // En botlane, le setup n'est affiché qu'une fois, après l'essentiel des deux fiches.
  const sheets = bundle ? lane.flatMap((entry) => findSheet(bundle, entry) ?? []) : []
  const sharedSetup = sheets.length > 1
  const gameTo = gameRoute(me, enemies)

  return (
    <Page
      title={`${meName} · ${enemyNames}`}
      back={{ name: 'home' }}
      wide
      actions={<IconButton icon="link" label="Copier le lien" onClick={() => void copyLink()} />}
      compact={{
        active: scrolled && !wide,
        title: (
          <>
            {lane.map((entry) => (
              <ChampionIcon key={entry.role} id={entry.enemy} size={1.75} />
            ))}
            <span>{enemyNames}</span>
            {sheets.length === 1 && <DifficultyMark level={sheets[0]!.difficulty as 1 | 2 | 3 | 4 | 5} />}
          </>
        ),
        actions: (
          <Link to={gameTo} className="icon-btn" aria-label="Mode en game" title="Mode en game">
            <Icon name="bolt" />
          </Link>
        ),
      }}
    >
      {error ? (
        <LoadError />
      ) : !bundle ? (
        <SheetSkeleton />
      ) : (
        <div className={`sheet${lane.length > 1 ? ' sheet--duo' : ''}`}>
          <div className="sheet__main">
            <GuardBanner compact />
            <div className="sheet__vs" ref={headRef}>
              <ChampionIcon id={me} size={2.5} />
              <span className="grow">
                <span className="muted small">Tu joues</span>
                <br />
                <strong>{meName}</strong>
              </span>
              <Link to={gameTo} className="btn btn--primary">
                <Icon name="bolt" size={1.125} />
                Mode en game
              </Link>
            </div>

            {lane.map((entry, i) => (
              <SpellScope key={entry.role} me={me} enemies={[entry.enemy]}>
                <EssentialsBlock me={me} entry={entry} sheet={findSheet(bundle, entry)} guide={bundle.guide} setup={!sharedSetup} main={i === 0} />
              </SpellScope>
            ))}
            {sharedSetup && (
              <SpellScope me={me} enemies={lane.map((l) => l.enemy)}>
                <LaneSetup me={me} sheets={sheets} guide={bundle.guide} />
              </SpellScope>
            )}

            <section className="pregame" aria-labelledby="pregame-title">
              <h2 className="sheet__h" id="pregame-title">
                Avant la game
              </h2>
              <GoalBar me={me} enemies={enemies} />
              <RevisionButton bundle={bundle} me={me} lane={lane} />
            </section>

            <ResultPanel me={me} enemies={enemies} />
            <SheetErrors me={me} enemies={enemies} />
            <NotesPanel me={me} lane={lane} />
            {lane.map((entry) => (
              <GlobalStat key={entry.role} bundle={bundle} entry={entry} showName={lane.length > 1} />
            ))}
          </div>

          <div className="sheet__detail">
            <h2 className="sheet__h">Le détail</h2>
            {lane.map((entry) => {
              const sheet = findSheet(bundle, entry)
              if (!sheet) return null
              return (
                <section key={entry.role} aria-label={`Détail contre ${championName(entry.enemy)}`}>
                  {lane.length > 1 && (
                    <p className="sheet__detailname">
                      <ChampionIcon id={entry.enemy} size={1.5} />
                      {championName(entry.enemy)}
                    </p>
                  )}
                  <SpellScope me={me} enemies={[entry.enemy]}>
                    <Detail sheet={sheet} kit={bundle.kits[entry.enemy] as SlimKit | undefined} locked={wide} />
                  </SpellScope>
                </section>
              )
            })}
            {lane.every((entry) => !findSheet(bundle, entry)) && (
              <p className="muted">Le détail arrivera avec la fiche. Tu peux déjà enregistrer tes parties et utiliser le mode en game.</p>
            )}
          </div>
        </div>
      )}
    </Page>
  )
}

interface EssentialsBlockProps {
  me: string
  entry: LaneEntry
  sheet: Matchup | undefined
  guide: Guide | null
  /** Faux en botlane à deux fiches : le setup est alors affiché une seule fois, plus bas. */
  setup: boolean
  /** Premier adversaire de la page : son portrait est la destination du portrait qui voyage. */
  main: boolean
}

function EssentialsBlock({ me, entry, sheet, guide, setup, main }: EssentialsBlockProps) {
  const state = useAppState()
  const key = matchupKey(me, entry.role, entry.enemy)
  const favorite = isFavorite(state, key)
  const trap = useMemo(() => findTrap(me, entry.role, entry.enemy, recordsByMatchup(liveGames(state))), [state, me, entry.role, entry.enemy])
  const name = championName(entry.enemy)
  // L'étoile ne « saute » que lorsqu'on vient de la toucher, pas à l'ouverture d'une fiche déjà favorite.
  const [starred, setStarred] = useState(false)
  const ref = useRef<HTMLElement>(null)
  useStagger(ref)
  return (
    <section className="essentials" aria-label={`L'essentiel contre ${name}`} ref={ref}>
      <header className="essentials__head">
        <ChampionIcon id={entry.enemy} size={4} hero={main ? 'main' : true} />
        <div className="grow">
          <p className="essentials__role">{ROLE_LABEL[entry.role]}</p>
          <h2 className="essentials__name">{name}</h2>
          <p className="essentials__meta">
            {sheet ? <DifficultyPill level={sheet.difficulty as 1 | 2 | 3 | 4 | 5} fill /> : <span className="badge">Bientôt</span>}
            {sheet && (
              <span className="muted small">
                <PatchLabel patch={sheet.patch} />
              </span>
            )}
            {sheet?.draft && <DraftBadge />}
          </p>
        </div>
        <IconButton
          icon="star"
          filled={favorite}
          active={favorite}
          className={`fav${starred && favorite ? ' fav--pop' : ''}`}
          label={favorite ? `Retirer ${name} des favoris` : `Ajouter ${name} aux favoris`}
          aria-pressed={favorite}
          onClick={() => {
            setStarred(!favorite)
            buzz(HAPTIC.tap)
            act((s, now) => toggleFavorite(s, key, now))
          }}
        />
      </header>
      {trap && <TrapNote alert={trap} role={entry.role} enemy={entry.enemy} named={false} />}
      {sheet ? (
        <>
          <Verdict sheet={sheet} />
          <Keys keys={sheet.keys} />
          <Callouts sheet={sheet} />
          {setup && <SetupStrip sheet={sheet} guide={guide} />}
          {setup && guide && <AdaptLink me={me} lane={[entry]} />}
        </>
      ) : (
        <EmptyState title="Fiche bientôt disponible" icon="matchups">
          La fiche contre {name} n'est pas encore écrite. Tes résultats sont quand même comptés dans ton suivi.
        </EmptyState>
      )}
    </section>
  )
}

/** Vers « Build selon la game », avec les adversaires de lane déjà remplis. */
function AdaptLink({ me, lane }: { me: string; lane: readonly LaneEntry[] }) {
  const support = lane.find((l) => l.role === 'support')?.enemy
  const direct = lane.find((l) => l.role !== 'support')?.enemy
  return (
    <Link to={buildRoute(me, { enemies: lane.map((l) => l.enemy), lane: direct, support })} className="btn btn--soft btn--block essentials__adapt">
      <Icon name="target" size={1.125} />
      Adapter le build à leur équipe
    </Link>
  )
}

/** Ce qui définit un setup, sans les notes : deux fiches d'accord là-dessus partagent le même bandeau. */
const setupCore = (sheet: Matchup): string => JSON.stringify([sheet.setup.runes, sheet.setup.summoners, sheet.setup.start, sheet.setup.build])

/** Notes des fiches pour un même bandeau, nommées par adversaire, sans répéter deux fois le même texte. */
function laneNotes(sheets: Matchup[], pick: (sheet: Matchup) => string | undefined): SetupNote[] {
  const seen = new Set<string>()
  return sheets.flatMap((sheet) => {
    const text = pick(sheet)
    if (!text || seen.has(text)) return []
    seen.add(text)
    return [{ label: `Contre ${championName(sheet.enemy)}`, text }]
  })
}

/** Setup de la lane : une seule fois si les deux fiches sont d'accord, sinon un par adversaire. */
function LaneSetup({ me, sheets, guide }: { me: string; sheets: Matchup[]; guide: Guide | null }) {
  const [first, ...rest] = sheets
  if (!first) return null
  const same = rest.every((s) => setupCore(s) === setupCore(first))
  return (
    <section className="essentials essentials--setup" aria-labelledby="lane-setup">
      <h2 className="essentials__setup" id="lane-setup">
        Ton setup
      </h2>
      {same ? (
        <SetupStrip
          sheet={first}
          guide={guide}
          notes={{ runes: laneNotes(sheets, (s) => s.setup.runesNote), build: laneNotes(sheets, (s) => s.setup.buildNote) }}
        />
      ) : (
        sheets.map((sheet) => (
          <div key={sheet.role} className="essentials__vs">
            <p className="sheet__detailname">
              <ChampionIcon id={sheet.enemy} size={1.5} />
              Contre {championName(sheet.enemy)}
            </p>
            <SetupStrip sheet={sheet} guide={guide} />
          </div>
        ))
      )}
      {guide && <AdaptLink me={me} lane={sheets} />}
    </section>
  )
}

/** Nom lisible d'une source : son titre si elle est décrite, sinon le début de son identifiant. */
function sourceLabel(id: string): string {
  const title = findSource(id)?.title
  if (title) return title
  const head = id.split('-')[0] ?? id
  return head.charAt(0).toUpperCase() + head.slice(1)
}

/** Winrate global relevé sur un site de stats, s'il existe pour cet adversaire. */
function GlobalStat({ bundle, entry, showName }: { bundle: ChampionBundle; entry: LaneEntry; showName: boolean }) {
  const stats = bundle.stats
  const row = stats?.rows.find((r) => r.enemy === entry.enemy && r.role === entry.role)
  if (!stats || !row) return null
  const details = [sourceLabel(stats.source), stats.rank, `patch ${stats.patch}`].join(', ')
  return (
    <p className="globalstat small muted">
      Winrate global{showName ? ` contre ${championName(entry.enemy)}` : ''} :{' '}
      <strong className="num">{formatPercent(row.winrate)}</strong>
      {row.games > 0 && <> sur {formatInt(row.games)} parties</>} ({details})
    </p>
  )
}
