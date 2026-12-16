/**
 * Liste des adversaires d'un de mes champions pour l'écran d'accueil :
 * champions du pool du rôle + champions ayant une fiche, avec tri et filtres.
 */
import type { AppIndex, DifficultyLevel, SheetRef } from '../data/app-types.ts'
import type { EnemyRole } from '../data/schema.ts'
import { matchupKey, played } from './state.ts'
import type { WinLoss } from './state.ts'

export interface Opponent {
  id: string
  name: string
  role: EnemyRole
  key: string
  /** null : pas encore de fiche (« Bientôt »). */
  sheet: SheetRef | null
  /** Taux de pick dans le rôle, en %, ou null hors pool. */
  pick: number | null
  record: WinLoss | null
}

export type SortMode = 'popular' | 'difficulty' | 'alpha' | 'worst'
export const SORT_LABELS: Record<SortMode, string> = {
  popular: 'Plus joués',
  difficulty: 'Difficulté',
  alpha: 'A → Z',
  worst: 'Mes pires',
}
/** « Mes pires » : au moins ce nombre de parties pour compter. */
export const WORST_MIN_GAMES = 2

type IndexSlice = Pick<AppIndex, 'champions' | 'pools' | 'sheets'>

/** Tous les adversaires connus pour `me` dans `role`, sans ordre particulier. */
export function listOpponents(index: IndexSlice, me: string, role: EnemyRole, records: ReadonlyMap<string, WinLoss>): Opponent[] {
  const names = new Map(index.champions.map((c) => [c.id, c.name]))
  const picks = new Map((index.pools?.[role] ?? []).map((p) => [p.id, p.pick]))
  const sheets = new Map(index.sheets.filter((s) => s.me === me && s.role === role).map((s) => [s.enemy, s]))
  const ids = new Set([...picks.keys(), ...sheets.keys()])
  ids.delete(me)
  return [...ids].map((id) => {
    const key = matchupKey(me, role, id)
    return {
      id, role, key,
      name: names.get(id) ?? id,
      sheet: sheets.get(id) ?? null,
      pick: picks.get(id) ?? null,
      record: records.get(key) ?? null,
    }
  })
}

const byName = (a: Opponent, b: Opponent) => a.name.localeCompare(b.name, 'fr')
const byPick = (a: Opponent, b: Opponent) => (b.pick ?? -1) - (a.pick ?? -1) || byName(a, b)
/** Les fiches existantes passent avant les « Bientôt » dans les tris qui dépendent d'une fiche. */
const sheetFirst = (a: Opponent, b: Opponent) => Number(b.sheet !== null) - Number(a.sheet !== null)

export function sortOpponents(list: readonly Opponent[], mode: SortMode): Opponent[] {
  const out = [...list]
  switch (mode) {
    case 'popular':
      return out.sort(byPick)
    case 'alpha':
      return out.sort(byName)
    case 'difficulty':
      return out.sort((a, b) => sheetFirst(a, b) || (b.sheet?.difficulty ?? 0) - (a.sheet?.difficulty ?? 0) || byPick(a, b))
    case 'worst': {
      const counts = (o: Opponent) => o.record !== null && played(o.record) >= WORST_MIN_GAMES
      const rate = (o: Opponent) => o.record!.wins / played(o.record!)
      return out.sort((a, b) => {
        const ca = counts(a)
        const cb = counts(b)
        if (ca !== cb) return ca ? -1 : 1
        if (ca && cb) return rate(a) - rate(b) || played(b.record!) - played(a.record!) || byPick(a, b)
        return byPick(a, b)
      })
    }
  }
}

/** Garde les adversaires dont la fiche a une des difficultés demandées (aucun filtre si la liste est vide). */
export function filterByDifficulty(list: readonly Opponent[], levels: readonly DifficultyLevel[]): Opponent[] {
  if (levels.length === 0) return [...list]
  return list.filter((o) => o.sheet !== null && levels.includes(o.sheet.difficulty))
}
