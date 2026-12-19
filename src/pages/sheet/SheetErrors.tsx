/** Sur la fiche : tes erreurs récurrentes contre cet adversaire, ou avec ce champion. Rien sans données. */
import { useMemo, useState } from 'react'
import { championName } from '../../app/content.ts'
import { useAppState } from '../../app/stores.ts'
import { ErrorList } from '../../components/Errors.tsx'
import { SectionTitle, Segmented } from '../../components/ui.tsx'
import { isErrorTag } from '../../data/coaching.ts'
import { topErrors } from '../../lib/coach.ts'
import { gamesForLane, liveGames } from '../../lib/state.ts'
import type { Enemies } from '../../lib/state.ts'

export function SheetErrors({ me, enemies }: { me: string; enemies: Enemies }) {
  const state = useAppState()
  const { lane, champion } = useMemo(() => {
    const games = liveGames(state)
    return {
      lane: topErrors(gamesForLane(games, me, enemies), isErrorTag),
      champion: topErrors(games.filter((g) => g.me === me), isErrorTag),
    }
  }, [state, me, enemies])
  const [scope, setScope] = useState<'lane' | 'champion'>(lane.errors.length > 0 ? 'lane' : 'champion')
  if (lane.errors.length === 0 && champion.errors.length === 0) return null
  const names = (['mid', 'adc', 'support'] as const).flatMap((r) => (enemies[r] ? [championName(enemies[r])] : [])).join(' + ')
  const both = lane.errors.length > 0 && champion.errors.length > 0
  const shown = scope === 'lane' && lane.errors.length > 0 ? lane : champion
  return (
    <section className="sheeterrors" aria-label="Tes erreurs récurrentes">
      <SectionTitle>Tes erreurs récurrentes</SectionTitle>
      {both ? (
        <Segmented
          label="Erreurs récurrentes"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'lane', label: `Contre ${names}` },
            { value: 'champion', label: `Avec ${championName(me)}` },
          ]}
        />
      ) : (
        <p className="muted small">{lane.errors.length > 0 ? `Contre ${names}` : `Avec ${championName(me)}, tous matchups`}</p>
      )}
      <ErrorList key={shown === lane ? 'lane' : 'champion'} top={shown} />
    </section>
  )
}
