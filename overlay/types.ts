/** Ce que le processus principal et les deux fenêtres s'échangent. */
import type { LaneEntry } from '../src/lib/lane.ts'

export type Match =
  /** Matchup reconnu : la ou les fiches de la lane. */
  | { kind: 'lane'; me: string; lane: LaneEntry[] }
  /** Mon champion est connu, pas mon adversaire direct : on fait défiler les adversaires. */
  | { kind: 'choose'; me: string; enemies: string[] }
  /** Champion sans fiches LaneLab. */
  | { kind: 'notMine'; champion: string }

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
}

export interface OverlayState {
  phase: 'idle' | 'game' | 'demo'
  match: Match | null
  /** Compteur de pages : chaque fenêtre le ramène au nombre de pages réel. */
  page: number
  visible: boolean
  settings: Settings
  /** Raccourcis que Windows a refusés (déjà pris par une autre app). */
  refusedKeys: string[]
}

export type Command =
  | { type: 'demo'; match: Match }
  | { type: 'stopDemo' }
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'settings'; patch: Partial<Settings> }

export const KEYS = ['F6', 'F7', 'F8', 'F9', 'F10', 'F11'] as const

export const DEFAULT_SETTINGS: Settings = { side: 'left', vertical: 45, scale: 100, opacity: 95, toggleKey: 'F9', nextKey: 'F10' }

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

/** Réglages lus sur le disque ou reçus d'une fenêtre : toute valeur inattendue reprend celle de `base`. */
export function cleanSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>
  const key = (v: unknown, fallback: string) => KEYS.find((k) => k === v) ?? fallback
  const next: Settings = {
    side: r.side === 'left' || r.side === 'right' ? r.side : base.side,
    vertical: clamp(r.vertical, 0, 100, base.vertical),
    scale: clamp(r.scale, 70, 140, base.scale),
    opacity: clamp(r.opacity, 40, 100, base.opacity),
    toggleKey: key(r.toggleKey, base.toggleKey),
    nextKey: key(r.nextKey, base.nextKey),
  }
  // Une touche ne peut pas faire deux choses.
  return next.toggleKey === next.nextKey ? { ...next, toggleKey: base.toggleKey, nextKey: base.nextKey } : next
}
