/**
 * Garde-fou anti-tilt : un message amical quand les parties enregistrées le suggèrent
 * (deux défaites de suite, trois dans la journée, longue session). Jamais bloquant, toujours
 * écartable, coupé dans les réglages. Jamais affiché en mode en game.
 */
import { useMemo } from 'react'
import { useNow } from '../app/hooks.ts'
import { setPrefs, useAppState, usePrefs } from '../app/stores.ts'
import { tiltGuard } from '../lib/coach.ts'
import type { Guard } from '../lib/coach.ts'
import { formatClock } from '../lib/format.ts'
import { liveGames } from '../lib/state.ts'
import { Icon } from './Icon.tsx'
import { IconButton } from './ui.tsx'

const TEXT: Record<Guard['kind'], { title: (g: Guard) => string; body: string; action: string }> = {
  pause: {
    title: () => 'Deux défaites de suite',
    body: "Trente minutes loin de l'écran : de l'eau, de l'air, autre chose. La prochaine partie se jouera mieux après.",
    action: 'Compris',
  },
  stop: {
    title: (g) => `${g.kind === 'stop' ? g.losses : 3} défaites aujourd'hui`,
    body: "C'est le bon moment pour arrêter les classées. Une normale ou un replay si tu veux encore jouer, tes LP t'attendront demain.",
    action: 'OK, je coupe',
  },
  long: {
    title: (g) => `${g.kind === 'long' ? formatDuration(g.minutes) : '2 h 30'} de session`,
    body: "Une vraie pause maintenant : lève-toi, bois un verre d'eau, puis décide combien de parties il te reste.",
    action: 'OK',
  },
}

/** 150 → "2 h 30". */
function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

function Countdown({ until }: { until: number }) {
  const now = useNow(1000)
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  return (
    <p className="guard__count num" role="timer" aria-label={`Pause : encore ${Math.ceil(left / 60)} minutes`}>
      <Icon name="clock" size={1} />
      {left > 0 ? <>Reprise dans {formatClock(left)}</> : 'Pause terminée, bonne reprise'}
    </p>
  )
}

/** `compact` (fiche) : le titre et le compte à rebours seulement, pour laisser l'essentiel à l'écran. */
export function GuardBanner({ compact = false }: { compact?: boolean }) {
  const prefs = usePrefs()
  const state = useAppState()
  const now = useNow(30_000, prefs.guard)
  const games = useMemo(() => liveGames(state), [state])
  const guard = prefs.guard ? tiltGuard(games, now) : null
  if (!guard || guard.key === prefs.guardDismissed) return null
  const text = TEXT[guard.kind]
  const dismiss = () => setPrefs({ guardDismissed: guard.key })
  return (
    <aside className={`guard guard--${guard.kind}${compact ? ' guard--compact' : ''}`} aria-label="Garde-fou anti-tilt">
      <div className="guard__head">
        <span className="guard__icon" aria-hidden="true">
          <Icon name={guard.kind === 'pause' ? 'clock' : guard.kind === 'stop' ? 'flag' : 'refresh'} size={1.125} />
        </span>
        <p className="guard__title grow">{text.title(guard)}</p>
        <IconButton icon="close" label="Fermer ce message" onClick={dismiss} />
      </div>
      {!compact && <p className="guard__body">{text.body}</p>}
      {guard.kind === 'pause' && <Countdown until={guard.until} />}
      {!compact && (
        <button type="button" className="text-link guard__ok" onClick={dismiss}>
          {text.action}
        </button>
      )}
    </aside>
  )
}
