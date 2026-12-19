/**
 * Objectif de la game : un seul à la fois, choisi avant la partie (fiche ou mode en game),
 * suggéré par les erreurs récurrentes. Il reste affiché en haut du mode en game.
 */
import { useMemo, useState } from 'react'
import { buzz, HAPTIC } from '../app/motion.ts'
import { act, useAppState } from '../app/stores.ts'
import { classicGoals, findGoal, GOALS, goalForTag, isErrorTag, tagLabel } from '../data/coaching.ts'
import type { Goal } from '../data/coaching.ts'
import { suggestGoals, topErrors } from '../lib/coach.ts'
import type { GoalSuggestion } from '../lib/coach.ts'
import { typo } from '../lib/format.ts'
import { gamesForLane, liveGames, setGoal } from '../lib/state.ts'
import type { Enemies } from '../lib/state.ts'
import { Icon } from './Icon.tsx'
import { Button, Dialog } from './ui.tsx'

/** Suggestions pour cette lane : erreurs du matchup, puis du champion, puis de toutes les parties. */
function useGoalSuggestions(me: string | undefined, enemies: Enemies | undefined): GoalSuggestion[] {
  const state = useAppState()
  return useMemo(() => {
    const games = liveGames(state)
    const scopes = [
      ...(me && enemies ? [topErrors(gamesForLane(games, me, enemies), isErrorTag)] : []),
      ...(me ? [topErrors(games.filter((g) => g.me === me), isErrorTag)] : []),
      topErrors(games, isErrorTag),
    ]
    return suggestGoals(scopes, (tag) => goalForTag(tag)?.id)
  }, [state, me, enemies])
}

interface GoalDialogProps {
  open: boolean
  onClose: () => void
  me?: string | undefined
  enemies?: Enemies | undefined
}

export function GoalDialog({ open, onClose, me, enemies }: GoalDialogProps) {
  const state = useAppState()
  const suggestions = useGoalSuggestions(me, enemies)
  const current = state.goal.id
  const suggested = new Set(suggestions.map((s) => s.goal))
  const classics = classicGoals().filter((g) => !suggested.has(g.id))
  const others = GOALS.filter((g) => !g.classic && !suggested.has(g.id))
  const pick = (id: string | null) => {
    act((s, now) => setGoal(s, id, now))
    buzz(HAPTIC.tap)
    onClose()
  }
  const row = (goal: Goal, sub?: string) => (
    <li key={goal.id}>
      <button type="button" className="goalopt" aria-pressed={current === goal.id} onClick={() => pick(goal.id)}>
        <span className="grow">
          <span className="goalopt__text">{typo(goal.text)}</span>
          {sub && <span className="goalopt__sub">{sub}</span>}
        </span>
        {current === goal.id && <Icon name="check" size={1.125} />}
      </button>
    </li>
  )
  return (
    <Dialog open={open} onClose={onClose} title="Objectif de la game">
      <div className="stack goalpick">
        <p className="muted">Un seul objectif, que tu peux tenir quoi qu'il arrive dans la partie. Il s'affiche en haut du mode en game.</p>
        {suggestions.length > 0 && (
          <section aria-labelledby="goal-sugg">
            <h3 className="goalpick__h" id="goal-sugg">
              D'après tes erreurs
            </h3>
            <ul className="goalpick__list">
              {suggestions.map((s) => {
                const goal = findGoal(s.goal)
                return goal ? row(goal, `${tagLabel(s.tag)} : ${s.count} de tes ${s.of} derniers débriefs`) : null
              })}
            </ul>
          </section>
        )}
        <section aria-labelledby="goal-classic">
          <h3 className="goalpick__h" id="goal-classic">
            Classiques
          </h3>
          <ul className="goalpick__list">{classics.map((g) => row(g))}</ul>
        </section>
        <section aria-labelledby="goal-others">
          <h3 className="goalpick__h" id="goal-others">
            Les autres
          </h3>
          <ul className="goalpick__list">{others.map((g) => row(g))}</ul>
        </section>
        {current && (
          <Button variant="ghost" block onClick={() => pick(null)}>
            Pas d'objectif cette fois
          </Button>
        )}
      </div>
    </Dialog>
  )
}

/**
 * L'objectif en cours, en une ligne : un toucher pour le choisir ou le changer.
 * `tone="game"` : en gros, pour le mode en game.
 */
export function GoalBar({ me, enemies, tone = 'sheet' }: { me?: string | undefined; enemies?: Enemies | undefined; tone?: 'sheet' | 'game' }) {
  const state = useAppState()
  const [open, setOpen] = useState(false)
  const goal = findGoal(state.goal.id)
  const suggestions = useGoalSuggestions(me, enemies)
  const hint = !goal && suggestions[0] ? findGoal(suggestions[0].goal) : undefined
  return (
    <>
      <button
        type="button"
        className={`goalbar goalbar--${tone}${goal ? ' is-set' : ''}`}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={goal ? `Objectif de la game : ${goal.text}. Changer` : "Choisir l'objectif de la game"}
      >
        <span className="goalbar__icon" aria-hidden="true">
          <Icon name="target" size={tone === 'game' ? 1.375 : 1.25} />
        </span>
        <span className="grow">
          <span className="goalbar__label">Objectif de la game</span>
          {/* La clé fait rejouer l'arrivée du texte à chaque nouvel objectif. */}
          <span className="goalbar__text" key={goal?.id ?? 'none'}>
            {goal ? typo(goal.text) : hint ? `Suggestion : ${typo(hint.text)}` : 'Choisis-en un avant de lancer'}
          </span>
        </span>
        <span className="goalbar__action">{goal ? 'Changer' : 'Choisir'}</span>
      </button>
      <GoalDialog open={open} onClose={() => setOpen(false)} me={me} enemies={enemies} />
    </>
  )
}
