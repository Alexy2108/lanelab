/** Ce que le processus principal et les deux fenêtres s'échangent. */
import type { LaneEntry } from '../src/lib/lane.ts'

export type Match =
  /** Matchup reconnu : la ou les fiches de la lane. */
  | { kind: 'lane'; me: string; lane: LaneEntry[]; enemies: string[]; allies: string[] }
  /** Mon champion est connu, pas mon adversaire direct : on fait défiler les adversaires. */
  | { kind: 'choose'; me: string; enemies: string[]; allies: string[] }
  /** Champion sans fiches LaneLab. */
  | { kind: 'notMine'; champion: string }

/** Blocs posés sur le jeu pendant la partie : des icônes, presque pas de texte. */
export const BLOCKS = [
  { id: 'watch', label: 'À surveiller', hint: 'Les sorts adverses qui décident du duel' },
  { id: 'skills', label: 'Ordre des sorts', hint: 'Lequel monter en premier' },
  { id: 'build', label: 'Build', hint: 'Tes objets dans l’ordre, adaptés à leur équipe' },
] as const
export type BlockId = (typeof BLOCKS)[number]['id']

/** Onglets de la fiche, dans l'ordre de défilement. */
export const SECTIONS = [
  { id: 'duel', label: 'Duel' },
  { id: 'plan', label: 'Plan' },
  { id: 'early', label: 'Début' },
  { id: 'mid', label: 'Après' },
  { id: 'build', label: 'Build' },
  { id: 'spells', label: 'Sorts' },
  { id: 'team', label: 'Équipe' },
] as const
export type SectionId = (typeof SECTIONS)[number]['id']

/** La fiche ouverte, les blocs seuls, ou rien. */
export type View = 'sheet' | 'blocks' | 'hidden'

/** Coin haut gauche, de 0 à 1 dans l'espace que l'élément laisse libre : il ne sort donc jamais de l'écran. */
export interface Position {
  x: number
  y: number
}
export type Placed = BlockId | 'sheet'
const PLACED: readonly Placed[] = [...BLOCKS.map((b) => b.id), 'sheet']

export interface Settings {
  blocks: BlockId[]
  /** Éléments déplacés à la main. Les autres restent rangés sur le côté. */
  positions: Partial<Record<Placed, Position>>
  side: 'left' | 'right'
  /** Taille, en %. */
  scale: number
  /** Opacité du fond seul, en % : le texte et les icônes restent toujours nets. */
  background: number
  /** Onglets de la fiche. */
  sections: SectionId[]
  /** Secondes avant que la fiche du début de partie se replie toute seule. 0 : jamais. */
  autoClose: number
  sheetKey: string
  nextKey: string
  hideKey: string
  /** Écran du jeu ; null : l'écran principal. */
  display: number | null
}

export interface OverlayState {
  phase: 'idle' | 'game' | 'demo'
  match: Match | null
  /** Compteur de pages de la fiche : chaque fenêtre le ramène au nombre de pages réel. */
  page: number
  view: View
  settings: Settings
  displays: { id: number; label: string }[]
  /** Raccourcis que Windows a refusés (déjà pris par une autre app). */
  refusedKeys: string[]
}

export type Command =
  | { type: 'demo'; match: Match }
  | { type: 'stopDemo' }
  | { type: 'sheet' }
  | { type: 'next' }
  | { type: 'hide' }
  | { type: 'copy'; text: string }
  | { type: 'settings'; patch: Partial<Settings> }

export const KEYS = ['F6', 'F7', 'F8', 'F9', 'F10', 'F11'] as const
export const AUTO_CLOSE = [30, 60, 120, 0] as const

export const DEFAULT_SETTINGS: Settings = {
  blocks: ['watch', 'skills', 'build'], positions: {}, side: 'left', scale: 100, background: 85,
  sections: ['duel', 'plan', 'build', 'spells', 'team'], autoClose: 60, sheetKey: 'F9', nextKey: 'F10', hideKey: 'F8', display: null,
}

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

function cleanPositions(raw: unknown): Settings['positions'] {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<Placed, Partial<Position> | null>>
  return Object.fromEntries(
    PLACED.flatMap((id) => {
      const p = r[id]
      return typeof p?.x === 'number' && typeof p.y === 'number' ? [[id, { x: clamp(p.x, 0, 1, 0), y: clamp(p.y, 0, 1, 0) }]] : []
    }),
  )
}

/** Réglages lus sur le disque ou reçus d'une fenêtre : toute valeur inattendue reprend celle de `base`. */
export function cleanSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>
  const key = (v: unknown, fallback: string) => KEYS.find((k) => k === v) ?? fallback
  const pick = <T extends string>(v: unknown, all: readonly { id: T }[]) => (Array.isArray(v) ? all.map((s) => s.id).filter((id) => v.includes(id)) : null)
  // « keys » : page de la version 0.2, dont les onglets ne correspondent plus.
  const sections = Array.isArray(r.sections) && !r.sections.includes('keys') ? pick(r.sections, SECTIONS) : null
  const next: Settings = {
    blocks: pick(r.blocks, BLOCKS) ?? base.blocks,
    positions: r.positions === undefined ? base.positions : cleanPositions(r.positions),
    side: r.side === 'left' || r.side === 'right' ? r.side : base.side,
    scale: clamp(r.scale, 70, 140, base.scale),
    background: clamp(r.background, 0, 100, base.background),
    sections: sections?.length ? sections : base.sections,
    autoClose: AUTO_CLOSE.find((s) => s === r.autoClose) ?? base.autoClose,
    sheetKey: key(r.sheetKey, base.sheetKey),
    nextKey: key(r.nextKey, base.nextKey),
    hideKey: key(r.hideKey, base.hideKey),
    display: typeof r.display === 'number' || r.display === null ? r.display : base.display,
  }
  // Une touche ne peut pas faire deux choses.
  if (new Set([next.sheetKey, next.nextKey, next.hideKey]).size === 3) return next
  return { ...next, sheetKey: base.sheetKey, nextKey: base.nextKey, hideKey: base.hideKey }
}
