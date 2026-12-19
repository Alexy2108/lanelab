/** Les trois magasins de l'app : données personnelles, préférences de l'appareil, chronos. */
import type { DifficultyLevel } from '../data/app-types.ts'
import type { SortMode } from '../lib/opponents.ts'
import { mergeStates, migrate } from '../lib/state.ts'
import type { StoredState } from '../lib/state.ts'
import { reviveTimers } from '../lib/summoners.ts'
import type { TimersState } from '../lib/summoners.ts'
import { createStore, safeStorage, useStore } from './storage.ts'

export const storage = safeStorage()

// ── Données personnelles (fusionnables : import aujourd'hui, synchro demain) ──
export const appState = createStore<StoredState>({
  key: 'lanelab:state',
  storage,
  revive: (raw) => migrate(raw),
  merge: mergeStates,
})
export const useAppState = (): StoredState => useStore(appState)
/** Applique une action pure de `lib/state.ts` avec l'heure courante. */
export const act = (fn: (state: StoredState, now: number) => StoredState): void => appState.update((s) => fn(s, Date.now()))

// ── Préférences propres à cet appareil (jamais fusionnées) ──
export const THEMES = [
  { id: 'sombre', name: 'Sombre minimal', hint: 'Presque noir, un seul accent', color: '#0b0c0f' },
  { id: 'hextech', name: 'Hextech', hint: 'Bleu nuit et or', color: '#06101a' },
  { id: 'clair', name: 'Clair', hint: 'Pour le plein jour', color: '#f5f5f2' },
  { id: 'aurore', name: 'Aurore', hint: 'Nuit prune et rose', color: '#120e1b' },
] as const
export type ThemeId = (typeof THEMES)[number]['id']

export interface Prefs {
  theme: ThemeId
  textSize: 'normal' | 'large'
  /** Dernier champion choisi dans « Je joue ». */
  me: string | null
  sort: SortMode
  difficulties: DifficultyLevel[]
  /** « auto » suit le réglage du système (prefers-reduced-motion) ; « reduced » coupe les animations. */
  motion: 'auto' | 'reduced'
  /** Vibrations sur les actions clés (Android ; iOS les ignore). */
  vibrations: boolean
  /** Bip court quand un chrono de sort d'invocateur revient (désactivé par défaut). */
  beep: boolean
  /** Garde-fou anti-tilt : propose une pause après une série de défaites ou une longue session. */
  guard: boolean
  /** Dernier message du garde-fou écarté (sa clé) : il ne revient pas, le suivant si. */
  guardDismissed: string | null
}

const DEFAULT_PREFS: Prefs = {
  theme: 'sombre', textSize: 'normal', me: null, sort: 'popular', difficulties: [], motion: 'auto', vibrations: true,
  beep: false, guard: true, guardDismissed: null,
}

function revivePrefs(raw: unknown): Prefs {
  const prefs = { ...DEFAULT_PREFS }
  if (typeof raw !== 'object' || raw === null) return prefs
  const r = raw as Record<string, unknown>
  if (THEMES.some((t) => t.id === r.theme)) prefs.theme = r.theme as ThemeId
  if (r.textSize === 'large') prefs.textSize = 'large'
  if (typeof r.me === 'string') prefs.me = r.me
  if (r.sort === 'popular' || r.sort === 'difficulty' || r.sort === 'alpha' || r.sort === 'worst') prefs.sort = r.sort
  if (Array.isArray(r.difficulties)) prefs.difficulties = r.difficulties.filter((d): d is DifficultyLevel => [1, 2, 3, 4, 5].includes(d as number))
  if (r.motion === 'reduced') prefs.motion = 'reduced'
  if (r.vibrations === false) prefs.vibrations = false
  if (r.beep === true) prefs.beep = true
  if (r.guard === false) prefs.guard = false
  if (typeof r.guardDismissed === 'string') prefs.guardDismissed = r.guardDismissed
  return prefs
}

export const prefs = createStore<Prefs>({ key: 'lanelab:prefs', storage, revive: revivePrefs })
export const usePrefs = (): Prefs => useStore(prefs)
export const setPrefs = (patch: Partial<Prefs>): void => prefs.update((p) => ({ ...p, ...patch }))

/** Applique thème, taille de texte et mouvement au document (et à la barre du navigateur). */
export function applyPrefs(p: Prefs): void {
  const root = document.documentElement
  root.dataset.theme = p.theme
  if (p.textSize === 'large') root.dataset.text = 'large'
  else delete root.dataset.text
  if (p.motion === 'reduced') root.dataset.motion = 'reduced'
  else delete root.dataset.motion
  const color = THEMES.find((t) => t.id === p.theme)?.color ?? THEMES[0].color
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

// ── Chronos du mode en game (propres à l'appareil) ──
export const timers = createStore<TimersState>({ key: 'lanelab:timers', storage, revive: reviveTimers })
export const useTimers = (): TimersState => useStore(timers)
