/** Ce que le processus principal et les deux fenêtres s'échangent. */
import type { LaneEntry } from '../src/lib/lane.ts'

export type Match =
  /** Matchup reconnu : la ou les fiches de la lane. */
  | { kind: 'lane'; me: string; lane: LaneEntry[]; enemies: string[]; allies: string[] }
  /** Mon champion est connu, pas mon adversaire direct : on fait défiler les adversaires. */
  | { kind: 'choose'; me: string; enemies: string[]; allies: string[] }
  /** Champion sans fiches LaneLab. */
  | { kind: 'notMine'; champion: string }

/** Pages du panneau, dans l'ordre de défilement. */
export const SECTIONS = [
  { id: 'keys', label: 'L’essentiel' },
  { id: 'build', label: 'Build' },
  { id: 'early', label: 'Début de lane' },
  { id: 'mid', label: 'Après la lane' },
  { id: 'spells', label: 'Sorts et combos' },
  { id: 'team', label: 'Leur équipe' },
] as const
export type SectionId = (typeof SECTIONS)[number]['id']

/** Panneau entier, barre d'une ligne, ou rien. */
export type View = 'full' | 'mini' | 'hidden'

export interface Settings {
  side: 'left' | 'right'
  /** Position verticale du panneau, de 0 (haut) à 100 (bas). */
  vertical: number
  /** Taille du panneau, en %. */
  scale: number
  /** Opacité du panneau, en %. */
  opacity: number
  toggleKey: string
  nextKey: string
  previousKey: string
  /** Pages affichées. */
  sections: SectionId[]
  /** La barre mini est une étape entre le panneau et rien. */
  mini: boolean
  /** Écran où poser le panneau ; null : l'écran principal. */
  display: number | null
}

export interface OverlayState {
  phase: 'idle' | 'game' | 'demo'
  match: Match | null
  /** Compteur de pages : chaque fenêtre le ramène au nombre de pages réel. */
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
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'copy'; text: string }
  | { type: 'settings'; patch: Partial<Settings> }

export const KEYS = ['F6', 'F7', 'F8', 'F9', 'F10', 'F11'] as const

export const DEFAULT_SETTINGS: Settings = {
  side: 'left', vertical: 45, scale: 100, opacity: 95, toggleKey: 'F9', nextKey: 'F10', previousKey: 'F8',
  sections: ['keys', 'build', 'early', 'spells', 'team'], mini: true, display: null,
}

/** Ce que montre la touche « afficher ou cacher » après la vue actuelle. */
export const nextView = (view: View, mini: boolean): View => (view === 'hidden' ? 'full' : view === 'full' && mini ? 'mini' : 'hidden')

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

/** Réglages lus sur le disque ou reçus d'une fenêtre : toute valeur inattendue reprend celle de `base`. */
export function cleanSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>
  const key = (v: unknown, fallback: string) => KEYS.find((k) => k === v) ?? fallback
  const picked = Array.isArray(r.sections) ? SECTIONS.map((s) => s.id).filter((id) => (r.sections as unknown[]).includes(id)) : []
  const next: Settings = {
    side: r.side === 'left' || r.side === 'right' ? r.side : base.side,
    vertical: clamp(r.vertical, 0, 100, base.vertical),
    scale: clamp(r.scale, 70, 140, base.scale),
    opacity: clamp(r.opacity, 40, 100, base.opacity),
    toggleKey: key(r.toggleKey, base.toggleKey),
    nextKey: key(r.nextKey, base.nextKey),
    previousKey: key(r.previousKey, base.previousKey),
    sections: picked.length > 0 ? picked : base.sections,
    mini: typeof r.mini === 'boolean' ? r.mini : base.mini,
    display: typeof r.display === 'number' || r.display === null ? r.display : base.display,
  }
  // Une touche ne peut pas faire deux choses.
  const keys = [next.toggleKey, next.nextKey, next.previousKey]
  if (new Set(keys).size === keys.length) return next
  // Réglages d'une version sans « page précédente » : on lui trouve une touche libre.
  if (r.previousKey === undefined && next.toggleKey !== next.nextKey) return { ...next, previousKey: KEYS.find((k) => k !== next.toggleKey && k !== next.nextKey)! }
  return { ...next, toggleKey: base.toggleKey, nextKey: base.nextKey, previousKey: base.previousKey }
}
