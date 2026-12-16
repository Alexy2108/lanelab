/** Suivi : bilan global, par champion et par matchup, parties récentes. */
import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { MINE, championName } from '../app/content.ts'
import { Link } from '../components/Link.tsx'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { Page } from '../components/Shell.tsx'
import { Button, EmptyState, IconButton, SectionTitle } from '../components/ui.tsx'
import { formatDay, formatRate, formatRecord } from '../lib/format.ts'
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

export function StatsPage() {
  const state = useAppState()
  const games = useMemo(() => liveGames(state), [state])
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'games', desc: true })
  const [shown, setShown] = useState(RECENT_PAGE)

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
      <div className="figures figures--big">
        <div>
          <strong className="num">{formatRate(winrate(overall))}</strong>
          <span>de victoires</span>
        </div>
        <div>
          <strong className="num">{formatRecord(overall)}</strong>
          <span>bilan</span>
        </div>
        <div>
          <strong className="num">{games.length}</strong>
          <span>partie{games.length > 1 ? 's' : ''}</span>
        </div>
      </div>

      <SectionTitle aside={<small>la plus récente à droite</small>}>{last20.length} dernières parties</SectionTitle>
      <ol className="streak" aria-label="Résultats récents">
        {last20.map((g) => (
          <li key={g.id} className={`wl ${g.win ? 'wl--w' : 'wl--l'}`} title={`${gameLabel(g)}, ${formatDay(g.ts)}`}>
            {g.win ? 'V' : 'D'}
            <span className="sr-only">{g.win ? 'ictoire' : 'éfaite'}</span>
          </li>
        ))}
      </ol>

      <SectionTitle>Par champion</SectionTitle>
      <ul className="list">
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
      </ul>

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
          <tbody>
            {sorted.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  <Link to={sheetRoute(r.me, { [r.role]: r.enemy })} className="table__matchup">
                    <ChampionIcon id={r.enemy} size={1.75} />
                    <span>
                      {championName(r.enemy)}
                      <span className="table__sub">
                        {ROLE_HINT[r.role] && `${ROLE_HINT[r.role]} · `}avec {championName(r.me)}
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
      <ul className="list">
        {games.slice(0, shown).map((g) => (
          <li key={g.id} className="list__row">
            <span className={`wl ${g.win ? 'wl--w' : 'wl--l'}`}>{g.win ? 'V' : 'D'}</span>
            <Link to={sheetRoute(g.me, g.enemies)} className="grow">
              <span className="list__title">{gameLabel(g)}</span>
              <br />
              <span className="list__sub">{formatDay(g.ts)}</span>
            </Link>
            <IconButton icon="trash" label={`Supprimer la partie ${gameLabel(g)}`} onClick={() => remove(g)} />
          </li>
        ))}
      </ul>
      {games.length > shown && (
        <p className="more">
          <Button variant="ghost" onClick={() => setShown(shown + RECENT_PAGE * 2)}>
            Voir plus
          </Button>
        </p>
      )}
    </Page>
  )
}

function gameLabel(game: GameRecord): string {
  const enemies = (['mid', 'adc', 'support'] as const).flatMap((role) => (game.enemies[role] ? [championName(game.enemies[role])] : []))
  return `${championName(game.me)}${enemies.length ? ` contre ${enemies.join(' + ')}` : ''}`
}

function MatchupList({ rows, tone }: { rows: MatchupRow[]; tone: 'go' | 'danger' }) {
  return (
    <ul className="list">
      {rows.map((r) => (
        <li key={r.key}>
          <Link to={sheetRoute(r.me, { [r.role]: r.enemy })} className="list__row">
            <ChampionIcon id={r.enemy} size={2.25} />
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
    </ul>
  )
}
