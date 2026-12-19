/** Enregistrer une partie puis ouvrir le débrief express (fiche et fin du mode en game). */
import { useRef, useState } from 'react'
import { INDEX } from '../../app/content.ts'
import { buzz, HAPTIC } from '../../app/motion.ts'
import { act } from '../../app/stores.ts'
import { DebriefDialog } from '../../components/Debrief.tsx'
import { addGame, newId } from '../../lib/state.ts'
import type { Enemies } from '../../lib/state.ts'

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
