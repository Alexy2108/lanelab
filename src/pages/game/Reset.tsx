/**
 * « Je viens de mourir » : une phrase calme et ton objectif, le temps du chrono de mort.
 * Un rappel personnel, jamais un conseil sur la partie en cours.
 */
import { useRef, useState } from 'react'
import { buzz, HAPTIC } from '../../app/motion.ts'
import { useAppState } from '../../app/stores.ts'
import { Icon } from '../../components/Icon.tsx'
import { Button, Dialog } from '../../components/ui.tsx'
import { findGoal, RESET_LINES } from '../../data/coaching.ts'
import { typo } from '../../lib/format.ts'

/** Une phrase au hasard, jamais deux fois la même de suite. */
function nextLine(previous: number): number {
  if (RESET_LINES.length < 2) return 0
  const n = Math.floor(Math.random() * (RESET_LINES.length - 1))
  return n >= previous ? n + 1 : n
}

export function DeathButton() {
  const state = useAppState()
  const goal = findGoal(state.goal.id)
  const [open, setOpen] = useState(false)
  const line = useRef(-1)
  const [shown, setShown] = useState(0)
  return (
    <>
      <div className="gdeath">
        <button
          type="button"
          className="gdeath__btn"
          onClick={() => {
            line.current = nextLine(line.current)
            setShown(line.current)
            buzz(HAPTIC.tap)
            setOpen(true)
          }}
        >
          <Icon name="refresh" size={1.125} />
          Je viens de mourir
        </button>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Trente secondes pour toi">
        <div className="reset">
          <span className="reset__breath" aria-hidden="true" />
          <p className="reset__line" aria-live="polite">
            {typo(RESET_LINES[shown] ?? '')}
          </p>
          {goal ? (
            <div className="reset__goal">
              <span className="goalbar__label">Ton objectif</span>
              <p>{typo(goal.text)}</p>
            </div>
          ) : (
            <p className="muted small">Pas d'objectif pour cette partie : la prochaine, choisis-en un en haut de cet écran.</p>
          )}
          <Button variant="primary" block onClick={() => setOpen(false)}>
            Je repars
          </Button>
        </div>
      </Dialog>
    </>
  )
}
