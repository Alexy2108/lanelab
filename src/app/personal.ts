/** Lectures personnelles branchées sur le contenu de l'app (fiches, guides, mes champions). */
import type { EnemyRole } from '../data/schema.ts'
import { personalBans, trapAlert } from '../lib/coach.ts'
import type { PersonalBan, TrapAlert } from '../lib/coach.ts'
import type { WinLoss } from '../lib/state.ts'
import { INDEX, MINE, roleOf } from './content.ts'

/** Alerte « matchup piège » pour un de mes champions face à un adversaire, ou null. */
export function findTrap(me: string, role: EnemyRole, enemy: string, records: ReadonlyMap<string, WinLoss>): TrapAlert | null {
  const myRole = roleOf(me)
  const others = MINE.filter((c) => c.role === myRole && c.id !== me).map((c) => c.id)
  return trapAlert({ me, role, enemy, others, records, sheets: INDEX.sheets })
}

/** Un à trois bans pour un de mes champions : son guide, ses fiches « très dur », mon bilan. */
export function bansFor(champion: string, records: ReadonlyMap<string, WinLoss>, exclude: readonly string[] = []): PersonalBan[] {
  const guide = INDEX.guides.find((g) => g.id === champion)
  return personalBans({ champion, guideBans: guide?.bans ?? [], sheets: INDEX.sheets, records, exclude })
}
