/**
 * Alerte « matchup piège » : ton bilan contre cet adversaire est mauvais. Les faits seulement
 * (ton bilan, les fiches), et tes autres champions du rôle qui s'en sortent mieux.
 */
import { Fragment } from 'react'
import { championName } from '../app/content.ts'
import { DIFFICULTY_LABELS } from '../data/constants.ts'
import type { DifficultyLevel } from '../data/app-types.ts'
import type { EnemyRole } from '../data/schema.ts'
import type { TrapAlert, TrapAlternative } from '../lib/coach.ts'
import { formatRecord } from '../lib/format.ts'
import { sheetRoute } from '../lib/lane.ts'
import { ChampionIcon } from './ChampionIcon.tsx'
import { Icon } from './Icon.tsx'
import { Link } from './Link.tsx'

function why(alt: TrapAlternative): string {
  if (alt.record) return formatRecord(alt.record)
  return alt.difficulty ? `fiche ${DIFFICULTY_LABELS[alt.difficulty as DifficultyLevel].toLowerCase()}` : ''
}

interface TrapNoteProps {
  alert: TrapAlert
  role: EnemyRole
  enemy: string
  /** Alternatives en liens vers leur fiche (sur une fiche) ou en simple texte (draft). */
  links?: boolean
  /** Écrire le nom de l'adversaire (inutile sur sa propre fiche). */
  named?: boolean
}

export function TrapNote({ alert, role, enemy, links = true, named = false }: TrapNoteProps) {
  return (
    <div className="trap" role="note">
      <p className="trap__title">
        <Icon name="alert" size={1} />
        <span>
          Matchup piège pour toi : <strong className="num">{formatRecord(alert.record)}</strong>
          {named && ` contre ${championName(enemy)}`}
        </span>
      </p>
      {alert.alternatives.length > 0 && (
        <p className="trap__alt">
          <span className="muted">Fait mieux ici :</span>
          {alert.alternatives.map((alt, i) => (
            <Fragment key={alt.champion}>
              {i > 0 && <span className="muted">,</span>}
              {links ? (
                <Link to={sheetRoute(alt.champion, { [role]: enemy })} className="trap__champ">
                  <ChampionIcon id={alt.champion} size={1.25} />
                  {championName(alt.champion)}
                  <span className="trap__why num">{why(alt)}</span>
                </Link>
              ) : (
                <span className="trap__champ">
                  <ChampionIcon id={alt.champion} size={1.25} />
                  {championName(alt.champion)}
                  <span className="trap__why num">{why(alt)}</span>
                </span>
              )}
            </Fragment>
          ))}
        </p>
      )}
    </div>
  )
}
