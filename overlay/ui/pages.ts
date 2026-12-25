/** Quels onglets la fiche montre, et lequel est ouvert. */
import type { ChampionBundle } from '../../src/data/app-types.ts'
import type { Matchup } from '../../src/data/schema.ts'
import { findSheet } from '../../src/lib/lane.ts'
import type { KnownMatch } from '../advice.ts'
import type { OverlayState, SectionId } from '../types.ts'

type Page = { section: SectionId; sheet?: Matchup }

export const PER_ENEMY: readonly SectionId[] = ['duel', 'plan', 'early', 'mid']

/** Onglets dans l'ordre de défilement. Ceux qui parlent d'un adversaire existent une fois par fiche. */
export function pagesOf(match: KnownMatch, bundle: ChampionBundle, sections: readonly SectionId[]): Page[] {
  const sheets =
    match.kind === 'lane'
      ? match.lane.map((entry) => findSheet(bundle, entry)).filter((s) => s !== undefined)
      : match.enemies.flatMap((enemy) => bundle.sheets.filter((s) => s.enemy === enemy))
  // Adversaire direct inconnu : seulement le duel de chacun, pour le trouver vite.
  return sections
    .filter((s) => match.kind === 'lane' || s === 'duel' || !PER_ENEMY.includes(s))
    .flatMap((section): Page[] => (PER_ENEMY.includes(section) ? sheets.map((sheet) => ({ section, sheet })) : [{ section }]))
}

export function currentPage(match: KnownMatch, bundle: ChampionBundle, { page, settings }: OverlayState): Partial<Page> {
  const pages = pagesOf(match, bundle, settings.sections)
  return pages[page % Math.max(1, pages.length)] ?? {}
}
