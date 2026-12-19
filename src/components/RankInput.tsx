/** Saisie d'un rang : palier et division dans une liste, LP au clavier ou par pas de 1. */
import { useId } from 'react'
import { formatTier } from '../lib/format.ts'
import { hasDivisions, TIERS } from '../lib/state.ts'
import type { Division, Tier } from '../lib/state.ts'
import { Icon } from './Icon.tsx'

export interface RankValue {
  tier: Tier
  div: Division
  lp: number
}

/** Toutes les marches du classement, de Fer IV à Challenger. */
const STEPS: { tier: Tier; div: Division }[] = TIERS.flatMap((tier) =>
  hasDivisions(tier) ? ([4, 3, 2, 1] as const).map((div) => ({ tier, div })) : [{ tier, div: 1 as const }],
)
const stepKey = (v: { tier: Tier; div: Division }) => `${v.tier}:${v.div}`

export function RankInput({ value, onChange }: { value: RankValue; onChange: (value: RankValue) => void }) {
  const id = useId()
  const max = hasDivisions(value.tier) ? 100 : 3000
  const setLp = (lp: number) => onChange({ ...value, lp: Math.max(0, Math.min(max, Math.round(lp))) })
  return (
    <div className="rankinput">
      <label className="select rankinput__tier">
        <span className="sr-only">Palier et division</span>
        <select
          value={stepKey(value)}
          onChange={(e) => {
            const step = STEPS.find((s) => stepKey(s) === e.target.value)
            if (step) onChange({ ...step, lp: hasDivisions(step.tier) ? Math.min(100, value.lp) : value.lp })
          }}
        >
          {STEPS.map((s) => (
            <option key={stepKey(s)} value={stepKey(s)}>
              {formatTier(s.tier, s.div)}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size={0.875} />
      </label>
      <div className="rankinput__lp">
        <button type="button" className="icon-btn" aria-label="Un LP de moins" onClick={() => setLp(value.lp - 1)}>
          <Icon name="minus" size={1.125} />
        </button>
        <label htmlFor={id} className="sr-only">
          LP
        </label>
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={String(value.lp)}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, '') || '0')
            if (Number.isFinite(n)) setLp(n)
          }}
          onFocus={(e) => e.target.select()}
        />
        <span className="rankinput__unit" aria-hidden="true">
          LP
        </span>
        <button type="button" className="icon-btn" aria-label="Un LP de plus" onClick={() => setLp(value.lp + 1)}>
          <Icon name="plus" size={1.125} />
        </button>
      </div>
    </div>
  )
}
