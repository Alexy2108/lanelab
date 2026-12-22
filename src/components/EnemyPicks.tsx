/** Picks adverses : recherche, champions les plus joués, et qui est en face de moi dans la lane. */
import { useId, useState } from 'react'
import { INDEX, championName } from '../app/content.ts'
import type { MyRole } from '../data/schema.ts'
import { normalize, searchChampions } from '../lib/search.ts'
import { ChampionIcon } from './ChampionIcon.tsx'
import { Icon } from './Icon.tsx'
import { IconButton, SectionTitle } from './ui.tsx'

export const MAX_ENEMIES = 5

export interface Picks {
  enemies: string[]
  /** Mid adverse, ou ADC adverse en botlane. */
  lane?: string
  /** Support adverse (botlane seulement). */
  support?: string
}

const without = (picks: Picks, id: string): Picks => ({
  enemies: picks.enemies,
  ...(picks.lane && picks.lane !== id && { lane: picks.lane }),
  ...(picks.support && picks.support !== id && { support: picks.support }),
})

interface EnemyPicksProps {
  role: MyRole
  picks: Picks
  onChange: (picks: Picks) => void
  /** Phrase affichée tant que l'adversaire direct n'est pas marqué. */
  hint: string
  /** Champion que je joue : absent des propositions. */
  me?: string
}

export function EnemyPicks({ role, picks, onChange, hint, me }: EnemyPicksProps) {
  const [query, setQuery] = useState('')
  const titleId = useId()
  const { enemies, lane, support } = picks

  const add = (id: string) => {
    if (enemies.includes(id) || enemies.length >= MAX_ENEMIES) return
    onChange({ ...picks, enemies: [...enemies, id] })
    setQuery('')
  }
  const remove = (id: string) => onChange({ ...without(picks, id), enemies: enemies.filter((e) => e !== id) })
  const mark = (id: string, as: 'lane' | 'support') => {
    const rest = without(picks, id)
    onChange(picks[as] === id ? rest : { ...rest, [as]: id })
  }

  // Suggestions : résultats de la recherche, sinon les champions les plus joués dans ma lane.
  const pool = INDEX.pools?.[role === 'mid' ? 'mid' : 'adc'] ?? []
  const suggestions = (
    normalize(query).length > 0
      ? searchChampions(query, INDEX.champions).map((c) => c.id)
      : [...pool.map((p) => p.id), ...(role === 'adc' ? (INDEX.pools?.support ?? []).map((p) => p.id) : [])]
  )
    .filter((id) => !enemies.includes(id) && id !== me)
    .slice(0, 8)

  return (
    <section aria-labelledby={titleId}>
      <SectionTitle id={titleId} aside={<small className="num">{enemies.length} / {MAX_ENEMIES}</small>}>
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
                  {role === 'mid' ? 'Mon vis-à-vis' : 'ADC'}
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
      {enemies.length < MAX_ENEMIES && (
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
      {enemies.length > 0 && !lane && <p className="muted small picks__hint">{hint}</p>}
    </section>
  )
}
