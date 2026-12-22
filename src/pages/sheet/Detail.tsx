/** Le détail d'une fiche : pour réviser entre deux games ou après une défaite. */
import { useState } from 'react'
import { findSource } from '../../app/content.ts'
import { Link } from '../../components/Link.tsx'
import { Icon } from '../../components/Icon.tsx'
import { SpellKey } from '../../components/ChampionIcon.tsx'
import { Txt } from '../../components/SpellText.tsx'
import { Bullets, Collapsible } from '../../components/ui.tsx'
import type { SlimKit } from '../../data/app-types.ts'
import type { Matchup } from '../../data/schema.ts'
import { formatCooldown } from '../../lib/format.ts'
import { matchupKey } from '../../lib/state.ts'

type SectionId = 'plan' | 'trades' | 'kill' | 'enemy' | 'track' | 'mistakes' | 'sources'

/** Sort suivi : touche, nom français et cooldown du kit, description officielle au toucher, puis le « pourquoi ». */
export function TrackedSpell({ spellKey, why, kit, compact = false }: { spellKey: string; why: string; kit: SlimKit | undefined; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const spell = spellKey === 'P' ? undefined : kit?.spells.find((s) => s.key === spellKey)
  const name = spellKey === 'P' ? kit?.passive.name : spell?.name
  const description = spellKey === 'P' ? kit?.passive.description : spell?.description
  const cooldown = formatCooldown(spell?.cooldown)
  return (
    <li className="spell">
      <SpellKey kit={kit} spellKey={spellKey} size={2} />
      <div className="grow">
        <p className="spell__head">
          {description && !compact ? (
            <button type="button" className="spell__name" aria-expanded={open} onClick={() => setOpen(!open)}>
              {name}
              <Icon name="info" size={0.875} />
            </button>
          ) : (
            <span className="spell__name">{name ?? (spellKey === 'P' ? 'Passif' : `Sort ${spellKey}`)}</span>
          )}
          {cooldown && <span className="spell__cd num">{cooldown}</span>}
        </p>
        {open && description && <p className="spell__desc">{description}</p>}
        <p className="spell__why">
          <Txt>{why}</Txt>
        </p>
      </div>
    </li>
  )
}

interface DetailProps {
  sheet: Matchup
  kit: SlimKit | undefined
  /** Grand écran : tout est ouvert, rien ne se replie. */
  locked: boolean
}

export function Detail({ sheet, kit, locked }: DetailProps) {
  const [open, setOpen] = useState<ReadonlySet<SectionId>>(() => new Set<SectionId>(['plan']))
  const toggle = (id: SectionId) => (value: boolean) => {
    const next = new Set(open)
    if (value) next.add(id)
    else next.delete(id)
    setOpen(next)
  }
  const sources = sheet.sources.map((id) => ({ id, source: findSource(id) }))
  const all: SectionId[] = ['plan', 'trades', 'kill', 'enemy', 'track', 'mistakes', ...(sources.length ? (['sources'] as const) : [])]
  const allOpen = all.every((id) => open.has(id))
  const fold = (id: SectionId) => ({ open: open.has(id), onToggle: toggle(id), locked })

  return (
    <div className="detail">
      {!locked && (
        <div className="detail__tools">
          <button type="button" className="text-link small" onClick={() => setOpen(new Set(allOpen ? [] : all))}>
            {allOpen ? 'Tout replier' : 'Tout déplier'}
          </button>
        </div>
      )}
      <Collapsible title="Plan de lane" {...fold('plan')}>
        <div className="phases">
          <div className="phase">
            <p className="phase__label">Niveaux 1 à 5</p>
            <Bullets items={sheet.phases.early} />
          </div>
          <div className="phase">
            <p className="phase__label">Niveau 6 et fin de lane</p>
            <Bullets items={sheet.phases.mid} />
          </div>
          <div className="phase">
            <p className="phase__label">Après la lane</p>
            <Bullets items={sheet.phases.late} />
          </div>
        </div>
      </Collapsible>
      <Collapsible title="Trades" {...fold('trades')}>
        <Bullets items={sheet.trading} />
      </Collapsible>
      <Collapsible title="Fenêtres de kill" {...fold('kill')}>
        <Bullets items={sheet.killWindow} tone="good" />
      </Collapsible>
      <Collapsible title="Ce que veut l'adversaire" {...fold('enemy')}>
        <p className="prose">
          <Txt>{sheet.enemyPlan}</Txt>
        </p>
      </Collapsible>
      <Collapsible title="Sorts à surveiller" count={sheet.track.length} {...fold('track')}>
        <ul className="spells">
          {sheet.track.map((t) => (
            <TrackedSpell key={t.key} spellKey={t.key} why={t.why} kit={kit} />
          ))}
        </ul>
      </Collapsible>
      <Collapsible title="Erreurs fréquentes" {...fold('mistakes')}>
        <Bullets items={sheet.mistakes} tone="bad" />
      </Collapsible>
      {sources.length > 0 && (
        <Collapsible title="Sources" count={sources.length} {...fold('sources')}>
          <ul className="sources">
            {sources.map(({ id, source }) => (
              <li key={id}>
                {source ? (
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-link">
                    {source.title}
                    <Icon name="external" size={0.875} />
                  </a>
                ) : (
                  <span className="muted">{id}</span>
                )}
                {source?.author && <span className="muted small"> · {source.author}</span>}
              </li>
            ))}
          </ul>
        </Collapsible>
      )}
      <p className="detail__quiz">
        <Link to={{ name: 'quizSession', deck: `matchup:${matchupKey(sheet.me, sheet.role, sheet.enemy)}` }} className="text-link">
          Réviser ce matchup en quiz
        </Link>
      </p>
    </div>
  )
}
