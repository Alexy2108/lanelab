/** « Tes erreurs récurrentes » : les trois erreurs qui reviennent le plus dans tes derniers débriefs. */
import type { CSSProperties } from 'react'
import { useRef } from 'react'
import { buzz, HAPTIC, useStagger } from '../app/motion.ts'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { goalForTag, tagLabel } from '../data/coaching.ts'
import { setGoal } from '../lib/state.ts'
import type { TopErrors } from '../lib/coach.ts'
import { typo } from '../lib/format.ts'
import { Icon } from './Icon.tsx'

/** « En faire mon objectif » : l'objectif lié à cette erreur devient celui de la prochaine partie. */
function GoalAction({ tag }: { tag: string }) {
  const state = useAppState()
  const goal = goalForTag(tag)
  if (!goal) return null
  if (state.goal.id === goal.id)
    return (
      <span className="errlist__goal is-current">
        <Icon name="target" size={0.875} />
        Ton objectif en cours
      </span>
    )
  return (
    <button
      type="button"
      className="errlist__goal"
      onClick={() => {
        act((s, now) => setGoal(s, goal.id, now))
        buzz(HAPTIC.tap)
        toast(`Objectif : ${goal.text}`)
      }}
    >
      <Icon name="target" size={0.875} />
      En faire mon objectif
    </button>
  )
}

export function ErrorList({ top }: { top: TopErrors }) {
  const ref = useRef<HTMLOListElement>(null)
  useStagger(ref)
  return (
    <ol className="errlist" ref={ref}>
      {top.errors.map((e, i) => (
        <li key={e.tag} className="errlist__row" style={{ '--i': i * 2 } as CSSProperties}>
          <span className="errlist__n num" aria-hidden="true">
            {i + 1}
          </span>
          <span className="grow">
            <span className="errlist__label">{typo(tagLabel(e.tag))}</span>
            <span className="errlist__sub num">
              {e.count} de tes {top.of} derniers débriefs
            </span>
            <span className="meter meter--err" aria-hidden="true">
              <i style={{ '--p': e.count / Math.max(1, top.of) } as CSSProperties} />
            </span>
            <GoalAction tag={e.tag} />
          </span>
        </li>
      ))}
    </ol>
  )
}
