/** « Mon résultat » : enregistrer une partie en un toucher, voir son bilan et ses derniers résultats. */
import { useMemo } from 'react'
import { championName } from '../../app/content.ts'
import { Link } from '../../components/Link.tsx'
import { act, useAppState } from '../../app/stores.ts'
import { toast } from '../../app/toast.ts'
import { Icon } from '../../components/Icon.tsx'
import { IconButton } from '../../components/ui.tsx'
import { formatDay, formatRate, formatRecord } from '../../lib/format.ts'
import { addGame, deleteGame, gamesForLane, liveGames, newId, restoreGame, tally, winrate } from '../../lib/state.ts'
import type { Enemies } from '../../lib/state.ts'

const SHOWN = 5

export function ResultPanel({ me, enemies }: { me: string; enemies: Enemies }) {
  const state = useAppState()
  const games = useMemo(() => gamesForLane(liveGames(state), me, enemies), [state, me, enemies])
  const record = tally(games)
  const last = games[0]
  const names = (['mid', 'adc', 'support'] as const).flatMap((role) => (enemies[role] ? [championName(enemies[role])] : []))

  const log = (win: boolean) => {
    const id = newId()
    act((s, now) => addGame(s, { me, enemies, win }, now, id))
    navigator.vibrate?.(12)
    toast(win ? 'Victoire enregistrée' : 'Défaite enregistrée', {
      action: { label: 'Annuler', run: () => act((s, now) => deleteGame(s, id, now)) },
    })
  }
  const remove = (id: string) => {
    act((s, now) => deleteGame(s, id, now))
    toast('Partie supprimée', { action: { label: 'Annuler', run: () => act((s, now) => restoreGame(s, id, now)) } })
  }

  return (
    <section className="result" aria-labelledby="result-title">
      <div className="section-title">
        <h2 id="result-title">Mon résultat</h2>
        {games.length > 0 && (
          <small className="num">
            <strong className="result__record">{formatRecord(record)}</strong> · {formatRate(winrate(record))}
          </small>
        )}
      </div>
      <div className="result__buttons">
        <button type="button" className="result__btn result__btn--win" onClick={() => log(true)}>
          <Icon name="check" />
          Victoire
        </button>
        <button type="button" className="result__btn result__btn--loss" onClick={() => log(false)}>
          <Icon name="cross" />
          Défaite
        </button>
      </div>
      {games.length === 0 ? (
        <p className="muted small result__hint">Un toucher enregistre ta game contre {names.join(' et ')}.</p>
      ) : (
        <>
          <ul className="result__list">
            {games.slice(0, SHOWN).map((g) => (
              <li key={g.id}>
                <span className={`wl ${g.win ? 'wl--w' : 'wl--l'}`}>{g.win ? 'V' : 'D'}</span>
                <span className="grow">
                  {g.win ? 'Victoire' : 'Défaite'}
                  <span className="muted small"> · {formatDay(g.ts)}</span>
                </span>
                <IconButton icon="trash" label="Supprimer cette partie" onClick={() => remove(g.id)} />
              </li>
            ))}
          </ul>
          {last && !last.win && (
            <p className="small result__hint">
              <Link to={{ name: 'postgame' }} className="text-link">
                Faire le bilan de cette défaite
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  )
}
