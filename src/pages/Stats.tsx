/** Suivi : bilan global, par champion et par matchup, parties récentes. */
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { INDEX, MINE, championName } from '../app/content.ts'
import { Link } from '../components/Link.tsx'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { useCountUp, useFlip, useStagger } from '../app/motion.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { DebriefDialog } from '../components/Debrief.tsx'
import { Page } from '../components/Shell.tsx'
import { ErrorList } from '../components/Errors.tsx'
import { findGoal, isErrorTag, tagLabel } from '../data/coaching.ts'
import { debriefCount, goalStats, sincePatch, topErrors } from '../lib/coach.ts'
import { GoalBar } from '../components/Goal.tsx'
import { GuardBanner } from '../components/Guard.tsx'
import { Button, EmptyState, IconButton, List, SectionTitle, Segmented } from '../components/ui.tsx'
import { formatDay, formatRate, formatRecord, typo } from '../lib/format.ts'
import { sheetRoute } from '../lib/lane.ts'
import { deleteGame, liveGames, parseMatchupKey, played, recordsByChampion, recordsByMatchup, restoreGame, tally, winrate } from '../lib/state.ts'
import type { GameRecord, WinLoss } from '../lib/state.ts'

/** Un matchup compte dans « meilleurs » et « pires » à partir de ce nombre de parties. */
const MIN_GAMES = 2
const RECENT_PAGE = 15
type SortKey = 'games' | 'rate' | 'name'

interface MatchupRow {
  key: string
  me: string
  enemy: string
  role: 'mid' | 'adc' | 'support'
  record: WinLoss
  rate: number
}

const ROLE_HINT = { mid: '', adc: 'ADC', support: 'Support' } as const
type Scope = 'all' | 'patch'

/** La courbe (SVG, survol, saisie des LP) vient à part : le reste du Suivi n'attend pas. */
const Progress = lazy(() => import('./stats/Progress.tsx'))

export function StatsPage() {
  const state = useAppState()
  const allGames = useMemo(() => liveGames(state), [state])
  const [scope, setScope] = useState<Scope>('all')
  // « Depuis ce patch » n'a de sens que s'il y a des parties des deux côtés.
  const current = INDEX.patch
  const onPatch = useMemo(() => (current ? sincePatch(allGames, current) : []), [allGames, current])
  const canFilter = onPatch.length > 0 && onPatch.length < allGames.length
  const games = canFilter && scope === 'patch' ? onPatch : allGames
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'games', desc: true })
  const [shown, setShown] = useState(RECENT_PAGE)
  const [editing, setEditing] = useState<string | null>(null)
  const tableBody = useFlip<HTMLTableSectionElement>()
  const recent = useFlip<HTMLUListElement>()
  useStagger(recent)

  const rows = useMemo<MatchupRow[]>(() => {
    const out: MatchupRow[] = []
    for (const [key, record] of recordsByMatchup(games)) {
      const m = parseMatchupKey(key)
      if (m) out.push({ key, ...m, record, rate: winrate(record) ?? 0 })
    }
    return out
  }, [games])

  if (games.length === 0)
    return (
      <Page title="Suivi" home>
        <EmptyState title="Aucune partie enregistrée" icon="stats">
          Après chaque game, ouvre la fiche du matchup et touche « Victoire » ou « Défaite ». Ton bilan se construit ici.
          <p>
            <Link to={{ name: 'home' }} className="text-link">
              Aller aux matchups
            </Link>
          </p>
        </EmptyState>
      </Page>
    )

  const overall = tally(games)
  const byChampion = recordsByChampion(games)
  const last20 = games.slice(0, 20).reverse()
  const sorted = [...rows].sort((a, b) => {
    const dir = sort.desc ? -1 : 1
    if (sort.key === 'name') return dir * championName(a.enemy).localeCompare(championName(b.enemy), 'fr')
    if (sort.key === 'rate') return dir * (a.rate - b.rate) || played(b.record) - played(a.record)
    return dir * (played(a.record) - played(b.record)) || b.rate - a.rate
  })
  const eligible = rows.filter((r) => played(r.record) >= MIN_GAMES)
  const best = [...eligible].sort((a, b) => b.rate - a.rate || played(b.record) - played(a.record)).slice(0, 3)
  const worst = [...eligible].sort((a, b) => a.rate - b.rate || played(b.record) - played(a.record)).slice(0, 3)
  const header = (key: SortKey, label: string, numeric = false) => (
    <th scope="col" className={numeric ? 'is-num' : undefined} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== 'name' })}>
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.desc ? ' ↓' : ' ↑') : ''}</span>
      </button>
    </th>
  )
  const remove = (game: GameRecord) => {
    act((s, now) => deleteGame(s, game.id, now))
    toast('Partie supprimée', { action: { label: 'Annuler', run: () => act((s, now) => restoreGame(s, game.id, now)) } })
  }

  return (
    <Page title="Suivi" home>
      <GuardBanner />
      {canFilter && (
        <div className="statscope">
          <Segmented<Scope>
            label="Parties comptées"
            value={scope}
            options={[
              { value: 'all', label: 'Toutes' },
              { value: 'patch', label: `Depuis le patch ${current}` },
            ]}
            onChange={setScope}
          />
          {scope === 'patch' && (
            <p className="muted small num">
              {allGames.length - onPatch.length} partie{allGames.length - onPatch.length > 1 ? 's' : ''} d'avant ce patch mise{allGames.length - onPatch.length > 1 ? 's' : ''} de côté
            </p>
          )}
        </div>
      )}
      <div className="figures figures--big">
        <div>
          <Figure value={formatRate(winrate(overall))}>
            <Count value={winrate(overall) ?? 0} format={formatRate} />
          </Figure>
          <span>de victoires</span>
        </div>
        <div>
          <Figure value={formatRecord(overall)}>
            <Count value={overall.wins} />V&nbsp;
            <Count value={overall.losses} />D
          </Figure>
          <span>bilan</span>
        </div>
        <div>
          <Figure value={String(games.length)}>
            <Count value={games.length} />
          </Figure>
          <span>partie{games.length > 1 ? 's' : ''}</span>
        </div>
      </div>

      <SectionTitle aside={<small>la plus récente à droite</small>}>{last20.length} dernières parties</SectionTitle>
      <Streak games={last20} />

      <Suspense fallback={<div className="progress-wait" aria-hidden="true" />}>
        <Progress games={games} />
      </Suspense>
      <StatsGoals games={games} />
      <StatsErrors games={games} />

      <SectionTitle>Par champion</SectionTitle>
      <List as="ul">
        {MINE.filter((c) => byChampion.has(c.id)).map((c) => {
          const record = byChampion.get(c.id)!
          const rate = winrate(record) ?? 0
          return (
            <li key={c.id} className="list__row">
              <ChampionIcon id={c.id} size={2.5} />
              <span className="grow">
                <span className="list__title">{championName(c.id)}</span>
                <span className="meter meter--wr" aria-hidden="true">
                  <i style={{ '--p': rate } as CSSProperties} />
                </span>
              </span>
              <span className="statcell num">
                <strong>{formatRate(rate)}</strong>
                <span>{formatRecord(record)}</span>
              </span>
            </li>
          )
        })}
      </List>

      {eligible.length > 0 && (
        <div className="bestworst">
          <section aria-label="Meilleurs matchups">
            <SectionTitle>Meilleurs matchups</SectionTitle>
            <MatchupList rows={best} tone="go" />
          </section>
          <section aria-label="Pires matchups">
            <SectionTitle>Pires matchups</SectionTitle>
            <MatchupList rows={worst} tone="danger" />
          </section>
        </div>
      )}

      <SectionTitle aside={<small className="num">{rows.length}</small>}>Par matchup</SectionTitle>
      <div className="tablewrap">
        <table className="table">
          <thead>
            <tr>
              {header('name', 'Matchup')}
              {header('games', 'Parties', true)}
              {header('rate', 'Victoires', true)}
            </tr>
          </thead>
          <tbody ref={tableBody}>
            {sorted.map((r) => (
              <tr key={r.key} data-flip={r.key}>
                <th scope="row">
                  <Link to={sheetRoute(r.me, { [r.role]: r.enemy })} className="table__matchup">
                    <ChampionIcon id={r.enemy} size={1.75} hero />
                    <span>
                      {championName(r.enemy)}
                      <span className="table__sub">
                        {ROLE_HINT[r.role] && `${ROLE_HINT[r.role]} · `}
                        <span>avec {championName(r.me)}</span>
                      </span>
                    </span>
                  </Link>
                </th>
                <td className="is-num num">{formatRecord(r.record)}</td>
                <td className="is-num num">{formatRate(r.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionTitle aside={<small className="num">{games.length}</small>}>Parties récentes</SectionTitle>
      <ul className="list" ref={recent}>
        {games.slice(0, shown).map((g) => {
          const enemies = enemyIds(g)
          return (
            <li key={g.id} data-flip={g.id} className="list__row gamerow">
              <Link to={sheetRoute(g.me, g.enemies)} className="gamerow__link grow">
                <ChampionIcon id={g.me} size={2.5} label={championName(g.me)} />
                <span className="grow">
                  <span className="gamerow__top">
                    <strong className={g.win ? 'c-go' : 'c-danger'}>{g.win ? 'Victoire' : 'Défaite'}</strong>
                    <span className="list__sub">{formatDay(g.ts)}</span>
                  </span>
                  {enemies.length > 0 && (
                    <span className="gamerow__vs">
                      <abbr title="contre">vs</abbr>
                      <span className="gamerow__faces" aria-hidden="true">
                        {enemies.map((id) => (
                          <ChampionIcon key={id} id={id} size={1.25} />
                        ))}
                      </span>
                      <span className="gamerow__names">{enemies.map(championName).join(' + ')}</span>
                    </span>
                  )}
                  <DebriefLine game={g} />
                </span>
              </Link>
              <IconButton icon="edit" label={`${g.tags ? 'Modifier le' : 'Faire le'} débrief : ${gameLabel(g)}`} onClick={() => setEditing(g.id)} />
              <IconButton icon="trash" label={`Supprimer la partie ${gameLabel(g)}`} onClick={() => remove(g)} />
            </li>
          )
        })}
      </ul>
      {games.length > shown && (
        <p className="more">
          <Button variant="ghost" onClick={() => setShown(shown + RECENT_PAGE * 2)}>
            Voir plus
          </Button>
        </p>
      )}
      <DebriefDialog gameId={editing} onClose={() => setEditing(null)} />
    </Page>
  )
}

/** L'objectif en cours et la part des objectifs tenus. */
function StatsGoals({ games }: { games: readonly GameRecord[] }) {
  const stats = goalStats(games)
  const rate = stats.answered > 0 ? stats.kept / stats.answered : 0
  return (
    <section aria-labelledby="stats-goals">
      <SectionTitle id="stats-goals">Tes objectifs</SectionTitle>
      <div className="stack">
        <GoalBar />
        {stats.answered > 0 ? (
          <div className="card goalstats">
            <p className="goalstats__head">
              <strong className="num">{formatRate(rate)}</strong>
              <span className="muted num">
                tenus · {stats.kept} sur {stats.answered} partie{stats.answered > 1 ? 's' : ''}
              </span>
            </p>
            <ul className="goalstats__list">
              {stats.byGoal.slice(0, 4).map((g) => (
                <li key={g.goal}>
                  <span className="grow">
                    {typo(findGoal(g.goal)?.text ?? 'Ancien objectif')}
                    <span className="meter" aria-hidden="true">
                      <i style={{ '--p': g.kept / g.answered } as CSSProperties} />
                    </span>
                  </span>
                  <span className="goalstats__n num">
                    {g.kept} / {g.answered}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="muted small">Après chaque partie, le débrief te demande si tu as tenu ton objectif : ta réussite s'affichera ici.</p>
        )}
      </div>
    </section>
  )
}

/** Erreurs récurrentes de toutes les parties, ou d'un champion. */
function StatsErrors({ games }: { games: readonly GameRecord[] }) {
  const [champion, setChampion] = useState<string | null>(null)
  const champions = MINE.map((c) => c.id).filter((id) => games.some((g) => g.me === id && g.tags !== undefined))
  const scoped = champion ? games.filter((g) => g.me === champion) : games
  const top = topErrors(scoped, isErrorTag)
  const debriefs = debriefCount(games)
  if (debriefs === 0) return null
  return (
    <section aria-labelledby="stats-errors">
      <SectionTitle id="stats-errors" aside={<small className="num">{debriefs} débrief{debriefs > 1 ? 's' : ''}</small>}>
        Tes erreurs récurrentes
      </SectionTitle>
      {champions.length > 1 && (
        <div className="chips statchips" role="group" aria-label="Champion">
          <button type="button" className="chip" aria-pressed={champion === null} onClick={() => setChampion(null)}>
            Tous
          </button>
          {champions.map((id) => (
            <button type="button" key={id} className="chip chip--champ" aria-pressed={champion === id} onClick={() => setChampion(id)}>
              <ChampionIcon id={id} size={1.25} />
              {championName(id)}
            </button>
          ))}
        </div>
      )}
      <div className="card">
        {top.errors.length > 0 ? (
          <ErrorList key={champion ?? 'all'} top={top} />
        ) : (
          <p className="muted small">
            Pas encore d'erreur qui revient{champion ? ` avec ${championName(champion)}` : ''}. Une erreur apparaît ici dès qu'elle revient dans deux débriefs.
          </p>
        )}
      </div>
    </section>
  )
}

/** Ce que dit le débrief d'une partie : erreurs, point positif, objectif, note. */
function DebriefLine({ game }: { game: GameRecord }) {
  const goal = findGoal(game.goal)
  const parts = [
    ...(game.tags ?? []).map(tagLabel),
    ...(goal && game.goalKept !== undefined ? [`objectif ${game.goalKept ? 'tenu' : 'manqué'}`] : []),
  ]
  if (parts.length === 0 && !game.note) return null
  return (
    <span className="gamerow__debrief">
      {parts.join(' · ')}
      {game.note && <span className="gamerow__note">« {game.note} »</span>}
    </span>
  )
}

const enemyIds = (game: GameRecord): string[] => (['mid', 'adc', 'support'] as const).flatMap((role) => game.enemies[role] ?? [])

function gameLabel(game: GameRecord): string {
  const enemies = enemyIds(game).map(championName)
  return `${championName(game.me)}${enemies.length ? ` contre ${enemies.join(' + ')}` : ''}`
}

/** Grand chiffre : la valeur qui roule pour les yeux, la valeur finale pour les lecteurs d'écran. */
function Figure({ value, children }: { value: string; children: ReactNode }) {
  return (
    <strong className="num">
      <span aria-hidden="true">{children}</span>
      <span className="sr-only">{value}</span>
    </strong>
  )
}

/** Chiffre qui monte de zéro à l'ouverture de la page, puis suit les changements. */
function Count({ value, format }: { value: number; format?: (n: number) => string }) {
  const shown = useCountUp(value, { from: 0, duration: 600 })
  return <>{format ? format(shown) : Math.round(shown)}</>
}

/** Les dernières parties en pastilles V / D, qui arrivent une à une. */
function Streak({ games }: { games: GameRecord[] }) {
  const ref = useRef<HTMLOListElement>(null)
  useStagger(ref)
  return (
    <ol className="streak" aria-label="Résultats récents" ref={ref}>
      {games.map((g, i) => (
        <li key={g.id} className={`wl ${g.win ? 'wl--w' : 'wl--l'}`} title={`${gameLabel(g)}, ${formatDay(g.ts)}`} style={{ '--i': i } as CSSProperties}>
          {g.win ? 'V' : 'D'}
          <span className="sr-only">{g.win ? 'ictoire' : 'éfaite'}</span>
        </li>
      ))}
    </ol>
  )
}

function MatchupList({ rows, tone }: { rows: MatchupRow[]; tone: 'go' | 'danger' }) {
  return (
    <List as="ul">
      {rows.map((r) => (
        <li key={r.key}>
          <Link to={sheetRoute(r.me, { [r.role]: r.enemy })} className="list__row">
            <ChampionIcon id={r.enemy} size={2.25} hero />
            <span className="grow">
              <span className="list__title">{championName(r.enemy)}</span>
              <br />
              <span className="list__sub">avec {championName(r.me)}</span>
            </span>
            <span className="statcell num">
              <strong className={`c-${tone}`}>{formatRate(r.rate)}</strong>
              <span>{formatRecord(r.record)}</span>
            </span>
          </Link>
        </li>
      ))}
    </List>
  )
}
