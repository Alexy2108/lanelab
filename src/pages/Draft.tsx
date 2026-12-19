/** Aide à la draft : quel champion prendre face aux picks adverses déjà visibles. */
import { useId, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { INDEX, MINE, championName, findSheetRef, roleOf, useLearn } from '../app/content.ts'
import { useCountUp, useFlip } from '../app/motion.ts'
import { Link } from '../components/Link.tsx'
import { useAppState, usePrefs } from '../app/stores.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { Bullets, IconButton, SectionTitle, Segmented, Skeleton } from '../components/ui.tsx'
import type { EnemyRole, MyRole } from '../data/schema.ts'
import { banSuggestions, joinNames, scoreDraft, VERDICT_LABELS } from '../lib/draft.ts'
import type { DraftReason, DraftResult } from '../lib/draft.ts'
import { typo } from '../lib/format.ts'
import { sheetRoute } from '../lib/lane.ts'
import { normalize, searchChampions } from '../lib/search.ts'
import { liveGames, recordsByMatchup } from '../lib/state.ts'
import type { WinLoss } from '../lib/state.ts'
import { findTrap } from '../app/personal.ts'
import { TrapNote } from '../components/Trap.tsx'

const MAX_ENEMIES = 5

export function DraftPage() {
  const prefs = usePrefs()
  const state = useAppState()
  const { data: learn, loading } = useLearn()
  const [role, setRole] = useState<MyRole>(() => roleOf(prefs.me ?? '') ?? 'mid')
  const [enemies, setEnemies] = useState<string[]>([])
  const [lane, setLane] = useState<string | undefined>()
  const [support, setSupport] = useState<string | undefined>()
  const [query, setQuery] = useState('')
  const ranking = useFlip<HTMLOListElement>()

  const records = useMemo(() => recordsByMatchup(liveGames(state)), [state])
  const candidates = MINE.filter((c) => c.role === role).map((c) => c.id)
  const results = scoreDraft({
    role, candidates, enemies, laneOpponent: lane, enemySupport: role === 'adc' ? support : undefined,
    sheets: INDEX.sheets, draft: learn?.draft ?? null, records, nameOf: championName,
  })
  const bans = banSuggestions(INDEX.guides, role, enemies)

  const add = (id: string) => {
    if (enemies.includes(id) || enemies.length >= MAX_ENEMIES) return
    setEnemies([...enemies, id])
    setQuery('')
  }
  const remove = (id: string) => {
    setEnemies(enemies.filter((e) => e !== id))
    if (lane === id) setLane(undefined)
    if (support === id) setSupport(undefined)
  }
  const mark = (id: string, as: 'lane' | 'support') => {
    if (as === 'lane') {
      setLane(lane === id ? undefined : id)
      if (support === id) setSupport(undefined)
    } else {
      setSupport(support === id ? undefined : id)
      if (lane === id) setLane(undefined)
    }
  }
  const changeRole = (next: MyRole) => {
    setRole(next)
    setSupport(undefined)
  }

  // Suggestions : résultats de la recherche, sinon les champions les plus joués dans ma lane.
  const pool = INDEX.pools?.[role === 'mid' ? 'mid' : 'adc'] ?? []
  const suggestions = (
    normalize(query).length > 0
      ? searchChampions(query, INDEX.champions).map((c) => c.id)
      : [...pool.map((p) => p.id), ...(role === 'adc' ? (INDEX.pools?.support ?? []).map((p) => p.id) : [])]
  )
    .filter((id) => !enemies.includes(id))
    .slice(0, 8)
  const full = enemies.length >= MAX_ENEMIES
  const laneLabel = role === 'mid' ? 'Mon vis-à-vis' : 'ADC'

  return (
    <Page title="Aide à la draft" back={{ name: 'learn' }}>
      <div className="stack stack--l">
        <section aria-label="Mon rôle">
          <Segmented
            label="Mon rôle"
            value={role}
            onChange={changeRole}
            options={[
              { value: 'mid', label: 'Je joue mid' },
              { value: 'adc', label: 'Je joue ADC' },
            ]}
          />
        </section>

        <section aria-labelledby="draft-enemies">
          <SectionTitle id="draft-enemies" aside={<small className="num">{enemies.length} / {MAX_ENEMIES}</small>}>
            Picks adverses
          </SectionTitle>
          {enemies.length > 0 && (
            <ul className="picks">
              {enemies.map((id) => (
                <li key={id} className={`pick${role === 'adc' ? ' pick--two' : ''}`}>
                  <ChampionIcon id={id} size={2.25} />
                  <span className="pick__name">{championName(id)}</span>
                  <span className="pick__marks">
                    <button type="button" className="chip" aria-pressed={lane === id} onClick={() => mark(id, 'lane')}>
                      {laneLabel}
                    </button>
                    {role === 'adc' && (
                      <button type="button" className="chip" aria-pressed={support === id} onClick={() => mark(id, 'support')}>
                        Support
                      </button>
                    )}
                  </span>
                  <IconButton icon="close" label={`Retirer ${championName(id)}`} onClick={() => remove(id)} />
                </li>
              ))}
            </ul>
          )}
          {!full && (
            <>
              <label className="field">
                <Icon name="search" size={1.125} />
                <span className="sr-only">Ajouter un champion adverse</span>
                <input
                  type="search"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Ajouter un champion adverse"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {suggestions.length > 0 ? (
                <div className="suggest" role="group" aria-label={query ? 'Résultats' : 'Les plus joués'}>
                  {suggestions.map((id) => (
                    <button type="button" key={id} className="suggest__item" onClick={() => add(id)}>
                      <ChampionIcon id={id} size={1.5} />
                      {championName(id)}
                    </button>
                  ))}
                </div>
              ) : (
                query && <p className="muted small">Aucun champion ne correspond à « {query.trim()} ».</p>
              )}
            </>
          )}
          {enemies.length > 0 && !lane && <p className="muted small picks__hint">Marque ton adversaire direct pour tenir compte de la fiche de matchup.</p>}
        </section>

        <section aria-labelledby="draft-ranking">
          <SectionTitle id="draft-ranking">Mes champions</SectionTitle>
          {enemies.length === 0 && !loading && <p className="muted small ranking__hint">Ajoute les picks adverses : le classement se fait au fur et à mesure.</p>}
          {loading ? (
            <Skeleton kind="list" label="Chargement de l'aide à la draft…" />
          ) : (
            <ol className="ranking" ref={ranking}>
              {results.map((result, i) => (
                <RankingRow
                  key={result.champion}
                  result={result}
                  first={i === 0 && enemies.length > 0}
                  lane={lane}
                  support={role === 'adc' ? support : undefined}
                  role={role}
                  records={records}
                />
              ))}
            </ol>
          )}
          {!loading && !learn?.draft && (
            <p className="muted small">Les traits de composition ne sont pas encore disponibles : le classement s'appuie sur les fiches et sur ton bilan.</p>
          )}
        </section>

        {bans.length > 0 && (
          <section aria-labelledby="draft-bans">
            <SectionTitle id="draft-bans">Bans conseillés</SectionTitle>
            <ul className="bans">
              {bans.slice(0, 6).map((ban) => (
                <li key={ban.champion}>
                  <ChampionIcon id={ban.champion} size={2.25} />
                  <span>
                    <strong>{championName(ban.champion)}</strong>
                    {ban.reasons.map((r) => (
                      <span className="bans__why" key={r.from}>
                        <span className="muted">Pour {championName(r.from)} : </span>
                        {r.why}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {learn?.draft && (
          <section aria-labelledby="draft-principles">
            <SectionTitle id="draft-principles">Principes de draft</SectionTitle>
            <Bullets items={learn.draft.principles} />
            {learn.draft.draft && <p className="muted small picks__hint">Contenu provisoire.</p>}
          </section>
        )}
      </div>
    </Page>
  )
}

interface RankingRowProps {
  result: DraftResult
  first: boolean
  lane: string | undefined
  support: string | undefined
  role: MyRole
  records: ReadonlyMap<string, WinLoss>
}

function RankingRow({ result, first, lane, support, role, records }: RankingRowProps) {
  // Mon bilan contre l'adversaire direct (ou le support adverse) est mauvais : on le dit.
  const traps = result.taken
    ? []
    : [
        ...(lane ? [{ enemy: lane, role: (role === 'mid' ? 'mid' : 'adc') as EnemyRole }] : []),
        ...(support ? [{ enemy: support, role: 'support' as const }] : []),
      ].flatMap((t) => {
        const alert = findTrap(result.champion, t.role, t.enemy, records)
        return alert ? [{ ...t, alert }] : []
      })
  const enemies = role === 'mid' ? { ...(lane && { mid: lane }) } : { ...(lane && { adc: lane }), ...(support && { support }) }
  const hasSheet =
    (lane !== undefined && findSheetRef(result.champion, role === 'mid' ? 'mid' : 'adc', lane) !== undefined) ||
    (support !== undefined && findSheetRef(result.champion, 'support', support) !== undefined)
  // Sans aucune raison qui compte, le score de 50 ne dit rien : pas de verdict.
  // Un champion déjà pris en face n'est plus jouable : pas de score ni de verdict.
  const judged = !result.taken && result.reasons.some((r) => r.delta !== 0)
  const score = Math.round(useCountUp(result.score))
  const tone = result.taken ? 'taken' : judged ? result.verdict : 'none'
  const verdict = result.taken ? 'Indisponible' : judged ? VERDICT_LABELS[result.verdict] : 'Pas encore d’avis'
  return (
    <li className={`rank rank--${tone}${first && judged ? ' is-first' : ''}`} data-flip={result.champion}>
      <div className="rank__head">
        <ChampionIcon id={result.champion} size={2.75} />
        <div className="grow">
          <p className="rank__name">{championName(result.champion)}</p>
          <p className="rank__verdict">{verdict}</p>
        </div>
        {!result.taken && (
          <div className="rank__score" role="img" aria-label={`Score ${result.score} sur 100`}>
            <span className="num" aria-hidden="true">
              {score}
            </span>
            <span className="rank__bar" aria-hidden="true">
              <i style={{ '--p': result.score / 100 } as CSSProperties} />
            </span>
          </div>
        )}
      </div>
      {traps.map((t) => (
        <TrapNote key={t.enemy} alert={t.alert} role={t.role} enemy={t.enemy} links={false} named />
      ))}
      {result.reasons.length > 0 && (
        <ul className="rank__reasons">
          {result.reasons.map((reason) => (
            <Reason key={reason.trait ? `${reason.trait.name}:${Math.sign(reason.delta)}` : `${reason.kind}:${reason.text}`} reason={reason} />
          ))}
        </ul>
      )}
      {hasSheet && (
        <Link to={sheetRoute(result.champion, enemies)} className="text-link small rank__link">
          Ouvrir la fiche
        </Link>
      )}
    </li>
  )
}

/**
 * Une raison du score. Pour un trait de composition : le trait et les ennemis qui le portent, puis
 * la phrase du guide ; toucher le nom du trait montre ce qu'il veut dire.
 */
function Reason({ reason }: { reason: DraftReason }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const { delta, trait } = reason
  return (
    <li className={delta > 0 ? 'is-plus' : delta < 0 ? 'is-minus' : undefined}>
      <span className="rank__delta num" aria-label={delta === 0 ? undefined : `${delta > 0 ? 'plus' : 'moins'} ${Math.abs(delta)}`}>
        {delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : '·'}
      </span>
      <span className="rank__text">
        {trait && (
          <span className="rank__trait">
            {trait.description ? (
              <button type="button" className="rank__traitbtn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
                {trait.name}
                <Icon name="info" size={0.875} />
              </button>
            ) : (
              <strong>{trait.name}</strong>
            )}
            <span className="rank__who">{joinNames(trait.enemies)}</span>
          </span>
        )}
        {trait?.description && (
          <span id={id} className="rank__desc" hidden={!open}>
            {typo(trait.description)}
          </span>
        )}
        <span>{typo(reason.text)}</span>
      </span>
    </li>
  )
}
