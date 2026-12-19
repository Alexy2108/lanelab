/** « Tes erreurs récurrentes » : les trois erreurs qui reviennent le plus dans tes derniers débriefs. */
import type { CSSProperties, ReactNode } from 'react'
import { useRef } from 'react'
import { useStagger } from '../app/motion.ts'
import { tagLabel } from '../data/coaching.ts'
import type { TopErrors } from '../lib/coach.ts'
import { typo } from '../lib/format.ts'

interface ErrorListProps {
  top: TopErrors
  /** Action proposée sous chaque erreur (ex. en faire l'objectif). */
  action?: (tag: string) => ReactNode
}

export function ErrorList({ top, action }: ErrorListProps) {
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
            {action?.(e.tag)}
          </span>
        </li>
      ))}
    </ol>
  )
}
