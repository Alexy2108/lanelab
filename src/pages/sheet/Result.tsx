/** « Mon résultat » : enregistrer une partie en un toucher, voir son bilan et ses derniers résultats. */
import { useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { INDEX, championName } from '../../app/content.ts'
import { buzz, HAPTIC, useCountUp } from '../../app/motion.ts'
import { Link } from '../../components/Link.tsx'
import { act, useAppState } from '../../app/stores.ts'
import { toast } from '../../app/toast.ts'
import { DebriefDialog } from '../../components/Debrief.tsx'
import { Icon } from '../../components/Icon.tsx'
import { IconButton } from '../../components/ui.tsx'
import { tagLabel } from '../../data/coaching.ts'
import { formatDay, formatRate } from '../../lib/format.ts'
import { addGame, deleteGame, gamesForLane, liveGames, newId, restoreGame, tally, winrate } from '../../lib/state.ts'
import type { Enemies } from '../../lib/state.ts'

const SHOWN = 5
/** Éclats autour du bouton « Victoire » : angle (en tours) et distance (en rem) de chacun. */
const SPARKS: readonly [number, number][] = [
  [0.02, 2.6], [0.14, 2.1], [0.27, 2.7], [0.39, 2.2], [0.52, 2.6], [0.64, 2.1], [0.77, 2.7], [0.89, 2.2],
]

/** Le débrief s'ouvre juste après l'éclat du bouton : le geste est confirmé avant que la feuille monte. */
const DEBRIEF_DELAY_MS = 320

/**
 * Enregistre une partie de cette lane (avec le patch du contenu et l'objectif en cours), puis ouvre
 * le débrief express. Partagé par la fiche et la fin du mode en game.
 */
export function useGameLogger(me: string, enemies: Enemies) {
  const [debrief, setDebrief] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const log = (win: boolean): string => {
    const id = newId()
    act((s, now) => addGame(s, { me, enemies, win, patch: INDEX.patch, goal: s.goal.id }, now, id))
    buzz(win ? HAPTIC.win : HAPTIC.loss)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setDebrief(id), DEBRIEF_DELAY_MS)
    return id
  }
  const dialog = <DebriefDialog gameId={debrief} fresh onClose={() => setDebrief(null)} />
  return { log, dialog }
}

/** Nombre qui « tique » : à chaque changement, la nouvelle valeur monte à la place de l'ancienne. */
function Tick({ value, animate }: { value: number; animate: boolean }) {
  return (
    <span className={animate ? 'tick' : undefined} key={value}>
      {value}
    </span>
  )
}

export function ResultPanel({ me, enemies }: { me: string; enemies: Enemies }) {
  const state = useAppState()
  const games = useMemo(() => gamesForLane(liveGames(state), me, enemies), [state, me, enemies])
  const record = tally(games)
  const last = games[0]
  const names = (['mid', 'adc', 'support'] as const).flatMap((role) => (enemies[role] ? [championName(enemies[role])] : []))
  const rate = useCountUp(Math.round((winrate(record) ?? 0) * 100))
  // Confirmation du dernier toucher : un éclat pour une victoire, un simple appui marqué pour une défaite.
  const [feedback, setFeedback] = useState<{ n: number; win: boolean } | null>(null)
  // Les parties déjà là à l'ouverture ne s'animent pas ; celles qu'on ajoute ensuite glissent en place.
  const [known] = useState(() => new Set(games.map((g) => g.id)))
  // Le bilan ne « tique » qu'après un geste, pas à l'ouverture de la page.
  const [touched, setTouched] = useState(false)

  const logger = useGameLogger(me, enemies)
  const log = (win: boolean) => {
    logger.log(win)
    setTouched(true)
    setFeedback({ n: (feedback?.n ?? 0) + 1, win })
  }
  const remove = (id: string) => {
    setTouched(true)
    act((s, now) => deleteGame(s, id, now))
    toast('Partie supprimée', { action: { label: 'Annuler', run: () => act((s, now) => restoreGame(s, id, now)) } })
  }

  return (
    <section className="result" aria-labelledby="result-title">
      <div className="section-title">
        <h2 id="result-title">Mon résultat</h2>
        {games.length > 0 && (
          <small className="num">
            <span className="sr-only">
              {record.wins} victoire{record.wins > 1 ? 's' : ''}, {record.losses} défaite{record.losses > 1 ? 's' : ''}, {formatRate(winrate(record))}
            </span>
            <span aria-hidden="true">
              <strong className="result__record">
                <Tick value={record.wins} animate={touched} />V <Tick value={record.losses} animate={touched} />D
              </strong>{' '}
              · {formatRate(Math.round(rate) / 100)}
            </span>
          </small>
        )}
      </div>
      <div className="result__buttons">
        <button type="button" className="result__btn result__btn--win" onClick={() => log(true)}>
          <span className={feedback?.win ? 'result__icon is-pop' : 'result__icon'} key={`icon-${feedback?.win ? feedback.n : 0}`}>
            <Icon name="check" />
          </span>
          Victoire
          {feedback?.win && (
            <span className="result__fx" key={`fx-${feedback.n}`} aria-hidden="true">
              {SPARKS.map(([turn, reach], i) => (
                <i key={i} style={{ '--a': `${turn}turn`, '--d': `${reach}rem` } as CSSProperties} />
              ))}
            </span>
          )}
        </button>
        <button type="button" className="result__btn result__btn--loss" onClick={() => log(false)}>
          <span className={feedback && !feedback.win ? 'result__icon is-pop' : 'result__icon'} key={`icon-${feedback && !feedback.win ? feedback.n : 0}`}>
            <Icon name="cross" />
          </span>
          Défaite
          {feedback && !feedback.win && <span className="result__fx" key={`fx-${feedback.n}`} aria-hidden="true" />}
        </button>
      </div>
      {games.length === 0 ? (
        <p className="muted small result__hint">Un toucher enregistre ta game contre {names.join(' et ')}.</p>
      ) : (
        <>
          <ul className="result__list">
            {games.slice(0, SHOWN).map((g) => (
              <li key={g.id} className={known.has(g.id) ? undefined : 'is-new'}>
                <span className={`wl ${g.win ? 'wl--w' : 'wl--l'}`}>{g.win ? 'V' : 'D'}</span>
                <span className="grow">
                  {g.win ? 'Victoire' : 'Défaite'}
                  <span className="muted small"> · {formatDay(g.ts)}</span>
                  {g.tags && g.tags.length > 0 && <span className="result__tags">{g.tags.map(tagLabel).join(' · ')}</span>}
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
      {logger.dialog}
    </section>
  )
}
