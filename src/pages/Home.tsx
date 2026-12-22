/** Accueil : « Je joue », recherche, puis la grille des adversaires (ou les deux sélecteurs de botlane). */
import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { INDEX, MINE, championName, preloadBundle } from '../app/content.ts'
import { useFlip, useStagger } from '../app/motion.ts'
import { Link } from '../components/Link.tsx'
import { navigate } from '../app/router.ts'
import { setPrefs, useAppState, usePrefs } from '../app/stores.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { GuardBanner } from '../components/Guard.tsx'
import { Icon } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { Button, DifficultyMark, EmptyState, List, SectionTitle } from '../components/ui.tsx'
import type { DifficultyLevel } from '../data/app-types.ts'
import { DIFFICULTY_LABELS } from '../data/constants.ts'
import type { EnemyRole, MyRole } from '../data/schema.ts'
import { formatRecord, typo } from '../lib/format.ts'
import { sheetRoute } from '../lib/lane.ts'
import { filterByDifficulty, listOpponents, SORT_LABELS, sortOpponents } from '../lib/opponents.ts'
import type { Opponent, SortMode } from '../lib/opponents.ts'
import type { Route } from '../lib/routes.ts'
import { matchScore, normalize, searchChampions } from '../lib/search.ts'
import { favoriteKeys, liveGames, liveNotes, matchupKey, notedKeys, parseMatchupKey, played, recentKeys, recordsByMatchup } from '../lib/state.ts'
import type { Note, WinLoss } from '../lib/state.ts'

const ROLE_GROUPS: { role: MyRole; label: string }[] = [
  { role: 'mid', label: 'Mid' },
  { role: 'adc', label: 'ADC' },
]
const LEVELS: DifficultyLevel[] = [1, 2, 3, 4, 5]
const RECENT_COUNT = 6

/** Sélection de botlane, gardée en mémoire pour la retrouver en revenant de la fiche. */
const botSelection = new Map<string, { adc?: string; sup?: string }>()

export function HomePage() {
  const prefs = usePrefs()
  const state = useAppState()
  const me = MINE.find((c) => c.id === prefs.me) ?? MINE[0]!
  const [query, setQuery] = useState('')

  const records = useMemo(() => recordsByMatchup(liveGames(state)), [state])
  const favorites = useMemo(() => new Set(favoriteKeys(state)), [state])
  const recents = useMemo(() => recentKeys(state, 40), [state])

  // Les fiches du champion choisi se chargent en avance : la fiche s'ouvre d'un coup, portrait compris.
  useEffect(() => preloadBundle(me.id), [me.id])

  return (
    <Page title="Matchups" home>
      <GuardBanner />
      <section aria-labelledby="je-joue">
        <SectionTitle
          id="je-joue"
          aside={
            <Link to={{ name: 'build', me: me.id }} className="text-link small">
              Build selon la game
            </Link>
          }
        >
          Je joue
        </SectionTitle>
        <div className="mine">
          {ROLE_GROUPS.map((group) => (
            <div className="mine__group" key={group.role} role="group" aria-label={group.label}>
              <span className="mine__role">{group.label}</span>
              <div className="mine__row">
                {MINE.filter((c) => c.role === group.role).map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    className="mine__chip"
                    aria-pressed={c.id === me.id}
                    onClick={() => {
                      setPrefs({ me: c.id })
                      setQuery('')
                    }}
                  >
                    <ChampionIcon id={c.id} size={2.875} />
                    <span>{championName(c.id)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="finder">
        <label className="field">
          <Icon name="search" size={1.125} />
          <span className="sr-only">Chercher un adversaire</span>
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Chercher un adversaire"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="icon-btn" aria-label="Effacer la recherche" onClick={() => setQuery('')}>
              <Icon name="close" size={1.125} />
            </button>
          )}
        </label>
        <div className="chips" role="group" aria-label="Tri et filtres">
          <label className="select">
            <Icon name="sort" size={1} />
            <span className="sr-only">Trier</span>
            <select value={prefs.sort} onChange={(e) => setPrefs({ sort: e.target.value as SortMode })}>
              {(Object.keys(SORT_LABELS) as SortMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {SORT_LABELS[mode]}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={0.875} />
          </label>
          {LEVELS.map((level) => {
            const on = prefs.difficulties.includes(level)
            return (
              <button
                type="button"
                key={level}
                className="chip"
                aria-pressed={on}
                onClick={() =>
                  setPrefs({ difficulties: on ? prefs.difficulties.filter((d) => d !== level) : [...prefs.difficulties, level].sort() })
                }
              >
                <DifficultyMark level={level} />
                {DIFFICULTY_LABELS[level]}
              </button>
            )
          })}
        </div>
      </div>

      {me.role === 'mid' ? (
        <OpponentSections
          key={me.id}
          me={me.id}
          role="mid"
          query={query}
          records={records}
          favorites={favorites}
          recents={recents}
          tile={(o) => ({ to: { name: 'sheet', me: me.id, enemy: o.id } })}
        />
      ) : (
        <BotPicker key={me.id} me={me.id} query={query} onPicked={() => setQuery('')} records={records} favorites={favorites} recents={recents} />
      )}
    </Page>
  )
}

// ───────────────────────────── sections d'adversaires ──────────────────────

type TileAction = { to: Route } | { selected: boolean; onPick: () => void }

interface SectionsProps {
  me: string
  role: EnemyRole
  query: string
  records: ReadonlyMap<string, WinLoss>
  favorites: ReadonlySet<string>
  recents: readonly string[]
  tile: (o: Opponent) => TileAction
}

function OpponentSections({ me, role, query, records, favorites, recents, tile }: SectionsProps) {
  const prefs = usePrefs()
  const all = useMemo(() => listOpponents(INDEX, me, role, records), [me, role, records])
  const q = normalize(query)

  const state = useAppState()
  const noted = useMemo(() => notedKeys(state), [state])
  const render = (list: readonly Opponent[]) => <TileGrid list={list} favorites={favorites} noted={noted} tile={tile} />

  if (q.length > 0) {
    // La recherche couvre tous les champions : ceux sans fiche apparaissent en « Bientôt ».
    const known = new Set(all.map((o) => o.id))
    const others: Opponent[] = INDEX.champions
      .filter((c) => !known.has(c.id) && c.id !== me)
      .map((c) => ({ id: c.id, name: c.name, role, key: matchupKey(me, role, c.id), sheet: null, pick: null, record: records.get(matchupKey(me, role, c.id)) ?? null }))
    const withSheetFirst = [...sortOpponents(all, 'popular'), ...others].sort(
      (a, b) => matchScore(q, b) - matchScore(q, a) || Number(b.sheet !== null) - Number(a.sheet !== null),
    )
    const results = searchChampions(query, withSheetFirst).slice(0, 24)
    const inNotes = q.length >= 3 ? liveNotes(state).filter((n) => n.key.startsWith(`${me}/`) && normalize(n.text).includes(q)) : []
    if (results.length === 0 && inNotes.length === 0)
      return (
        <EmptyState title="Aucun champion trouvé" icon="search">
          Vérifie l'orthographe : « {query.trim()} » ne correspond à aucun champion ni à tes notes.
        </EmptyState>
      )
    return (
      <>
        {results.length > 0 && (
          <section aria-label="Résultats de la recherche">
            <SectionTitle aside={<small className="num">{results.length}</small>}>Résultats</SectionTitle>
            {render(results)}
          </section>
        )}
        {inNotes.length > 0 && <NoteResults notes={inNotes} />}
      </>
    )
  }

  const filtered = filterByDifficulty(all, prefs.difficulties)
  const sorted = sortOpponents(filtered, prefs.sort)
  const ready = all.filter((o) => o.sheet !== null).length
  const favs = sorted.filter((o) => favorites.has(o.key))
  const byKey = new Map(filtered.map((o) => [o.key, o]))
  const recentList = recents
    .map((key) => byKey.get(key))
    .filter((o): o is Opponent => o !== undefined && !favorites.has(o.key))
    .slice(0, RECENT_COUNT)

  if (all.length === 0)
    return (
      <EmptyState title="Bientôt" icon="matchups">
        Les fiches de {championName(me)} arrivent. En attendant, le mode en game et ses chronos sont déjà utilisables.
      </EmptyState>
    )

  return (
    <>
      {favs.length > 0 && (
        <section aria-label="Favoris">
          <SectionTitle>Favoris</SectionTitle>
          {render(favs)}
        </section>
      )}
      {recentList.length > 0 && (
        <section aria-label="Récents">
          <SectionTitle>Récents</SectionTitle>
          {render(recentList)}
        </section>
      )}
      <section aria-label="Tous les adversaires">
        <SectionTitle
          aside={
            <small className="num">
              {ready} fiche{ready > 1 ? 's' : ''} sur {all.length}
            </small>
          }
        >
          {role === 'mid' ? 'Tous les adversaires' : role === 'adc' ? 'Tous les ADC' : 'Tous les supports'}
        </SectionTitle>
        {sorted.length > 0 ? (
          render(sorted)
        ) : (
          <EmptyState title="Aucune fiche pour ce filtre">
            <Button variant="ghost" onClick={() => setPrefs({ difficulties: [] })}>
              Retirer les filtres
            </Button>
          </EmptyState>
        )}
      </section>
    </>
  )
}

/** Notes du joueur qui contiennent la recherche : un toucher ouvre la fiche. */
function NoteResults({ notes }: { notes: readonly Note[] }) {
  return (
    <section aria-label="Dans tes notes">
      <SectionTitle aside={<small className="num">{notes.length}</small>}>Dans tes notes</SectionTitle>
      <List as="ul">
        {notes.slice(0, 12).map((note) => {
          const m = parseMatchupKey(note.key)
          if (!m) return null
          return (
            <li key={note.id}>
              <Link to={sheetRoute(m.me, { [m.role]: m.enemy })} className="list__row">
                <ChampionIcon id={m.enemy} size={2.25} hero />
                <span className="grow">
                  <span className="list__title">{championName(m.enemy)}</span>
                  <span className="list__sub noteresult">{typo(note.text)}</span>
                </span>
                <Icon name="chevronRight" size={1.125} />
              </Link>
            </li>
          )
        })}
      </List>
    </section>
  )
}

/**
 * Grille de tuiles : entrée en cascade au premier affichage, puis glissement des tuiles
 * quand le tri, un filtre ou la recherche change leur ordre.
 */
function TileGrid({ list, favorites, noted, tile }: { list: readonly Opponent[]; favorites: ReadonlySet<string>; noted: ReadonlySet<string>; tile: (o: Opponent) => TileAction }) {
  const ref = useFlip<HTMLUListElement>()
  useStagger(ref)
  return (
    <ul className="tiles" ref={ref}>
      {list.map((o, i) => (
        <li key={o.id} data-flip={o.id} style={{ '--i': i } as CSSProperties}>
          <OpponentTile o={o} favorite={favorites.has(o.key)} noted={noted.has(o.key)} action={tile(o)} />
        </li>
      ))}
    </ul>
  )
}

function OpponentTile({ o, favorite, noted, action }: { o: Opponent; favorite: boolean; noted: boolean; action: TileAction }) {
  const games = o.record && played(o.record) > 0 ? o.record : null
  const body = (
    <>
      {noted && (
        <span className="tile__noted">
          <span className="sr-only">Tu as des notes sur ce matchup</span>
        </span>
      )}
      <span className="tile__icon">
        <ChampionIcon id={o.id} size={3.25} hero={'to' in action} />
        {favorite && (
          <span className="tile__fav">
            <Icon name="star" size={0.75} filled />
            <span className="sr-only">Favori</span>
          </span>
        )}
      </span>
      <span className="tile__name">{o.name}</span>
      <span className="tile__meta">
        {o.sheet ? <DifficultyMark level={o.sheet.difficulty} /> : <span className="tile__soon">Bientôt</span>}
        {games && <span className="num">{formatRecord(games)}</span>}
      </span>
    </>
  )
  const className = `tile${o.sheet ? '' : ' tile--soon'}`
  if ('to' in action)
    return (
      <Link to={action.to} className={className}>
        {body}
      </Link>
    )
  return (
    <button type="button" className={className} aria-pressed={action.selected} onClick={action.onPick}>
      {body}
    </button>
  )
}

// ───────────────────────────── botlane : deux sélecteurs ───────────────────

interface BotPickerProps {
  me: string
  query: string
  onPicked: () => void
  records: ReadonlyMap<string, WinLoss>
  favorites: ReadonlySet<string>
  recents: readonly string[]
}

type BotSlot = 'adc' | 'sup'
const SLOT_ROLE: Record<BotSlot, EnemyRole> = { adc: 'adc', sup: 'support' }
const SLOT_LABEL: Record<BotSlot, string> = { adc: 'ADC adverse', sup: 'Support adverse' }

function BotPicker({ me, query, onPicked, records, favorites, recents }: BotPickerProps) {
  const [picked, setPicked] = useState<{ adc?: string; sup?: string }>(() => botSelection.get(me) ?? {})
  const [slot, setSlot] = useState<BotSlot>(() => (picked.adc && !picked.sup ? 'sup' : 'adc'))

  const choose = (which: BotSlot, id: string | undefined) => {
    const next = { ...picked }
    if (id === undefined || next[which] === id) delete next[which]
    else next[which] = id
    botSelection.set(me, next)
    setPicked(next)
    onPicked()
    // Après un premier choix, on passe à l'autre emplacement s'il est encore vide.
    const other: BotSlot = which === 'adc' ? 'sup' : 'adc'
    if (next[which] && !next[other]) setSlot(other)
  }

  const names = [picked.adc, picked.sup].filter((id): id is string => id !== undefined).map(championName)
  const lane: Route = { name: 'bot', me, ...picked }

  return (
    <>
      <div className="slots" role="group" aria-label="Lane adverse">
        {(['adc', 'sup'] as const).map((which) => {
          const id = picked[which]
          return (
            <div className={`slot${slot === which ? ' is-active' : ''}`} key={which}>
              <button type="button" className="slot__main" aria-pressed={slot === which} onClick={() => setSlot(which)}>
                <span className="slot__label">{SLOT_LABEL[which]}</span>
                <span className="slot__value">
                  {id ? (
                    <>
                      <ChampionIcon id={id} size={1.75} />
                      <span>{championName(id)}</span>
                    </>
                  ) : (
                    <span className="muted">À choisir</span>
                  )}
                </span>
              </button>
              {id && (
                <button type="button" className="icon-btn slot__clear" aria-label={`Retirer ${championName(id)}`} onClick={() => choose(which, undefined)}>
                  <Icon name="close" size={1} />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <OpponentSections
        key={slot}
        me={me}
        role={SLOT_ROLE[slot]}
        query={query}
        records={records}
        favorites={favorites}
        recents={recents}
        tile={(o) => ({ selected: picked[slot] === o.id, onPick: () => choose(slot, o.id) })}
      />

      {names.length > 0 && (
        <div className="lanebar">
          <Button variant="primary" block onClick={() => navigate(lane)}>
            Voir la lane : {names.join(' + ')}
            <Icon name="chevronRight" size={1.125} />
          </Button>
        </div>
      )}
    </>
  )
}
