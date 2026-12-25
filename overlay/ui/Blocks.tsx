/** Les trois blocs de la partie. Une question par bloc, une ligne, des icônes. */
import { Fragment } from 'react'
import { championName, findItem, summonerName } from '../../src/app/content.ts'
import { ChampionIcon, GameIcon, SpellKey } from '../../src/components/ChampionIcon.tsx'
import type { ChampionBundle, SlimKit } from '../../src/data/app-types.ts'
import type { Guide, Matchup, SummonerKey } from '../../src/data/schema.ts'
import { isAdapted } from '../advice.ts'
import type { Advice } from '../advice.ts'

const ICON = 1.75

export const Chevron = () => (
  <svg className="ov__chev" viewBox="0 0 6 10" aria-hidden="true"><path d="M1 1l4 4-4 4" /></svg>
)

export function Item({ name, adapted = false }: { name: string; adapted?: boolean }) {
  return (
    <span className={`ov__icon${adapted ? ' is-adapted' : ''}`} role="img" aria-label={name}>
      <GameIcon kind="items" id={findItem(name)?.id} />
    </span>
  )
}

export const Summoner = ({ id }: { id: SummonerKey }) => (
  <span className="ov__icon" role="img" aria-label={summonerName(id)}><GameIcon kind="summoners" id={id} /></span>
)

export function WatchBlock({ sheets, bundle }: { sheets: readonly Matchup[]; bundle: ChampionBundle }) {
  return (
    <div className="ov__watch">
      {sheets.map((sheet) => (
        <div className="ov__row" key={sheet.enemy}>
          <ChampionIcon id={sheet.enemy} size={ICON} label={championName(sheet.enemy)} />
          <i className="ov__bar" />
          <Tracked sheet={sheet} kit={bundle.kits[sheet.enemy]} />
        </div>
      ))}
    </div>
  )
}

export function Tracked({ sheet, kit }: { sheet: Matchup; kit: SlimKit | undefined }) {
  return (
    <span className="ov__row ov__row--enemy">
      {sheet.track.map((t) => <SpellKey key={t.key} kit={kit} spellKey={t.key} size={ICON} />)}
    </span>
  )
}

export function SkillsBlock({ guide, kit }: { guide: Guide; kit: SlimKit | undefined }) {
  return (
    <span className="ov__row ov__row--me">
      {guide.skillOrder.max.map((key, i) => (
        <Fragment key={key}>
          {i > 0 && <Chevron />}
          <SpellKey kit={kit} spellKey={key} size={ICON} />
        </Fragment>
      ))}
    </span>
  )
}

export function BuildBlock({ advice: { plan } }: { advice: Advice }) {
  return (
    <span className="ov__row ov__path">
      <Item name={plan.boots.name} adapted={isAdapted(plan.boots)} />
      <i className="ov__bar" />
      {plan.items.map((item, i) => (
        <Fragment key={item.name}>
          {i > 0 && <Chevron />}
          <Item name={item.name} adapted={isAdapted(item)} />
        </Fragment>
      ))}
    </span>
  )
}
