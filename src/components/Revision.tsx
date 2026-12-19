/**
 * Révision express : trois cartes du matchup, pendant l'écran de chargement. Même moteur que le
 * quiz (boîtes de Leitner, progression partagée), même carte qui se retourne.
 */
import { lazy, Suspense, useMemo, useState } from 'react'
import { championName } from '../app/content.ts'
import { useNow } from '../app/hooks.ts'
import { useAppState } from '../app/stores.ts'
import type { ChampionBundle } from '../data/app-types.ts'
import { cardsFromBundle, deckStats } from '../lib/quiz.ts'
import type { LaneEntry } from '../lib/lane.ts'
import { matchupKey } from '../lib/state.ts'
import { Icon } from './Icon.tsx'
import { Dialog, Skeleton } from './ui.tsx'

/** La session de quiz vient avec la page Quiz : chargée au premier toucher, déjà en cache hors ligne. */
const QuizSession = lazy(() => import('../pages/Quiz.tsx').then((m) => ({ default: m.QuizSession })))

const REVISION_SIZE = 3

export function RevisionButton({ bundle, me, lane, tone = 'sheet' }: { bundle: ChampionBundle; me: string; lane: LaneEntry[]; tone?: 'sheet' | 'game' }) {
  const state = useAppState()
  const [open, setOpen] = useState(false)
  const [round, setRound] = useState(0)
  const now = useNow(60_000)
  const keyList = lane.map((l) => matchupKey(me, l.role, l.enemy)).join('|')
  const cards = useMemo(() => {
    const keys = keyList.split('|')
    return cardsFromBundle(bundle, championName).filter((c) => c.matchup !== undefined && keys.includes(c.matchup))
  }, [bundle, keyList])
  if (cards.length === 0) return null
  const stats = deckStats(cards, state.cards, now)
  const count = Math.min(REVISION_SIZE, cards.length)
  const sub = stats.due > 0 ? `${stats.due} à revoir` : stats.fresh > 0 ? `${stats.fresh} nouvelle${stats.fresh > 1 ? 's' : ''}` : 'tout est à jour'
  return (
    <>
      <button type="button" className={`revise revise--${tone}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="revise__icon" aria-hidden="true">
          <Icon name="quiz" size={1.125} />
        </span>
        <span className="grow">
          <span className="revise__title">Réviser ({count} carte{count > 1 ? 's' : ''})</span>
          <span className="revise__sub">Pendant l'écran de chargement · {sub}</span>
        </span>
        <Icon name="chevronRight" size={1.125} />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Révision express">
        {open && (
          <Suspense fallback={<Skeleton kind="lines" />}>
            <QuizSession key={round} deck="all" cards={cards} size={REVISION_SIZE} onAgain={() => setRound(round + 1)} onClose={() => setOpen(false)} />
          </Suspense>
        )}
      </Dialog>
    </>
  )
}
