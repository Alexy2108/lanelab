/**
 * Chronos des sorts d'invocateur adverses : constantes et calculs.
 *
 * C'EST LE SEUL FICHIER qui contient des valeurs de jeu en dur. Les vrais cooldowns
 * viennent de `data/game/summoners.json` (Data Dragon) ; ce qui suit ne sert que de
 * secours ou n'existe pas dans Data Dragon.
 *
 * Tout est pur : l'heure (`now`, en ms) est toujours passée en paramètre.
 */
import type { LaneRoleId } from '../data/app-types.ts'
import type { SummonerKey } from '../data/schema.ts'
import { formatClock } from './format.ts'

/**
 * Cooldowns de secours, en secondes. APPROXIMATIFS : utilisés seulement si
 * `data/game/summoners.json` est absent. Châtiment : délai entre deux charges
 * (comme Data Dragon), pas le temps de recharge d'une charge.
 */
export const FALLBACK_COOLDOWNS: Record<SummonerKey, number> = {
  flash: 300,
  ignite: 180,
  teleport: 300,
  barrier: 180,
  exhaust: 240,
  cleanse: 240,
  heal: 240,
  ghost: 240,
  smite: 15,
}

/** Noms de secours, si la liste des sorts d'invocateur n'est pas chargée. */
export const FALLBACK_NAMES: Record<SummonerKey, string> = {
  flash: 'Saut éclair',
  ignite: 'Embrasement',
  teleport: 'Téléportation',
  barrier: 'Barrière',
  exhaust: 'Fatigue',
  cleanse: 'Purge',
  heal: 'Soins',
  ghost: 'Fantôme',
  smite: 'Châtiment',
}

/**
 * Hâte des sorts d'invocateur. Ces valeurs ne sont PAS dans Data Dragon :
 * À VÉRIFIER À CHAQUE PATCH (wiki ou client du jeu).
 */
export const IONIAN_BOOTS_SUMMONER_HASTE = 10
export const COSMIC_INSIGHT_SUMMONER_HASTE = 18

export const SUMMONER_KEYS: SummonerKey[] = ['flash', 'ignite', 'teleport', 'barrier', 'exhaust', 'cleanse', 'heal', 'ghost', 'smite']
export const LANE_ROLES: LaneRoleId[] = ['top', 'jungle', 'mid', 'adc', 'support']

export const ROLE_LABELS: Record<LaneRoleId, string> = { top: 'Top', jungle: 'Jungle', mid: 'Mid', adc: 'ADC', support: 'Support' }

/** Sorts par défaut de chaque rôle adverse (modifiables dans l'app). */
export const DEFAULT_SPELLS: Record<LaneRoleId, [SummonerKey, SummonerKey]> = {
  top: ['flash', 'teleport'],
  jungle: ['flash', 'smite'],
  mid: ['flash', 'ignite'],
  adc: ['flash', 'barrier'],
  support: ['flash', 'ignite'],
}

/** Mots utilisés dans le texte à coller dans le chat. */
const CHAT_ROLES: Record<LaneRoleId, string> = { top: 'top', jungle: 'jgl', mid: 'mid', adc: 'adc', support: 'sup' }
const CHAT_SPELLS: Record<SummonerKey, string> = {
  flash: 'flash', ignite: 'ignite', teleport: 'tp', barrier: 'barrier', exhaust: 'exhaust',
  cleanse: 'cleanse', heal: 'heal', ghost: 'ghost', smite: 'smite',
}

// ───────────────────────────── état ────────────────────────────────────────

export const TIMERS_VERSION = 1
export type Slot = 0 | 1
export type TimerId = `${LaneRoleId}:${Slot}`

export interface RowConfig {
  spells: [SummonerKey, SummonerKey]
  /** Bottes de lucidité. */
  boots: boolean
  /** Rune Savoir cosmique. */
  cosmic: boolean
}

export interface RunningTimer {
  /** Début du compte à rebours (ms). */
  startedAt: number
  /** Moment où le sort revient (ms). */
  endsAt: number
  /** Durée totale d'origine, en secondes (sert à la jauge). */
  total: number
}

/** Repère de l'horloge de la partie : à l'instant `at` (ms), la partie en était à `gameSec` secondes. */
export interface GameClock {
  at: number
  gameSec: number
}

export interface TimersState {
  version: typeof TIMERS_VERSION
  rows: Record<LaneRoleId, RowConfig>
  timers: Partial<Record<TimerId, RunningTimer>>
  clock: GameClock | null
}

export const timerId = (role: LaneRoleId, slot: Slot): TimerId => `${role}:${slot}`

export function defaultTimers(): TimersState {
  const rows = {} as Record<LaneRoleId, RowConfig>
  for (const role of LANE_ROLES) rows[role] = { spells: [...DEFAULT_SPELLS[role]], boots: false, cosmic: false }
  return { version: TIMERS_VERSION, rows, timers: {}, clock: null }
}

const isSummonerKey = (v: unknown): v is SummonerKey => typeof v === 'string' && (SUMMONER_KEYS as string[]).includes(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Relit un état sauvegardé sans jamais lever : tout ce qui est invalide reprend sa valeur par défaut. */
export function reviveTimers(raw: unknown): TimersState {
  const state = defaultTimers()
  if (typeof raw !== 'object' || raw === null) return state
  const r = raw as { rows?: Record<string, Partial<RowConfig>>; timers?: Record<string, Partial<RunningTimer>>; clock?: Partial<GameClock> | null }
  for (const role of LANE_ROLES) {
    const row = r.rows?.[role]
    if (row) {
      const [a, b] = Array.isArray(row.spells) ? row.spells : []
      if (isSummonerKey(a) && isSummonerKey(b) && a !== b) state.rows[role].spells = [a, b]
      state.rows[role].boots = row.boots === true
      state.rows[role].cosmic = row.cosmic === true
    }
    for (const slot of [0, 1] as const) {
      const t = r.timers?.[timerId(role, slot)]
      if (t && isNum(t.startedAt) && isNum(t.endsAt) && isNum(t.total) && t.total > 0)
        state.timers[timerId(role, slot)] = { startedAt: t.startedAt, endsAt: t.endsAt, total: t.total }
    }
  }
  if (r.clock && isNum(r.clock.at) && isNum(r.clock.gameSec) && r.clock.gameSec >= 0) state.clock = { at: r.clock.at, gameSec: r.clock.gameSec }
  return state
}

// ───────────────────────────── calculs ─────────────────────────────────────

/** Cooldown de base d'un sort : données du patch si elles existent, sinon valeur de secours. */
export function baseCooldown(key: SummonerKey, data: readonly { key: SummonerKey; cooldown: number }[] = []): number {
  return data.find((s) => s.key === key)?.cooldown ?? FALLBACK_COOLDOWNS[key]
}

export const rowHaste = (row: Pick<RowConfig, 'boots' | 'cosmic'>): number =>
  (row.boots ? IONIAN_BOOTS_SUMMONER_HASTE : 0) + (row.cosmic ? COSMIC_INSIGHT_SUMMONER_HASTE : 0)

/** cooldown = base × 100 / (100 + hâte), en secondes. */
export const effectiveCooldown = (base: number, haste: number): number => (base * 100) / (100 + Math.max(0, haste))

/** Secondes restantes, arrondies vers le haut (jamais négatif). */
export const remainingSec = (timer: RunningTimer, now: number): number => Math.max(0, Math.ceil((timer.endsAt - now) / 1000))

export const isDone = (timer: RunningTimer, now: number): boolean => timer.endsAt <= now

/** Un sort est « bientôt de retour » dans ses 30 dernières secondes (ou son dernier quart, s'il est plus court). */
export const SOON_SEC = 30
export function isSoon(timer: RunningTimer, now: number): boolean {
  const left = (timer.endsAt - now) / 1000
  return left > 0 && left <= Math.min(SOON_SEC, timer.total / 4)
}

/** Part écoulée, entre 0 et 1. */
export function progress(timer: RunningTimer, now: number): number {
  const span = timer.endsAt - timer.startedAt
  if (span <= 0) return 1
  return Math.min(1, Math.max(0, (now - timer.startedAt) / span))
}

// ───────────────────────────── actions ─────────────────────────────────────

/** Lance le chrono d'un emplacement à partir du cooldown de base du sort. */
export function startTimer(state: TimersState, role: LaneRoleId, slot: Slot, base: number, now: number): TimersState {
  const total = effectiveCooldown(base, rowHaste(state.rows[role]))
  const timer: RunningTimer = { startedAt: now, endsAt: now + Math.round(total * 1000), total }
  return { ...state, timers: { ...state.timers, [timerId(role, slot)]: timer } }
}

/** Décale la fin d'un chrono (ex. −10 s quand tu as vu le sort partir un peu avant). */
export function adjustTimer(state: TimersState, id: TimerId, deltaSec: number, now: number): TimersState {
  const timer = state.timers[id]
  if (!timer) return state
  return { ...state, timers: { ...state.timers, [id]: { ...timer, endsAt: Math.max(now, timer.endsAt + deltaSec * 1000) } } }
}

export function clearTimer(state: TimersState, id: TimerId): TimersState {
  if (!state.timers[id]) return state
  const timers = { ...state.timers }
  delete timers[id]
  return { ...state, timers }
}

/** Retire les chronos terminés depuis plus de `keepMs` (le temps d'afficher « Dispo »). */
export function pruneFinished(state: TimersState, now: number, keepMs = 8000): TimersState {
  const stale = (Object.keys(state.timers) as TimerId[]).filter((id) => state.timers[id]!.endsAt + keepMs <= now)
  if (stale.length === 0) return state
  const timers = { ...state.timers }
  for (const id of stale) delete timers[id]
  return { ...state, timers }
}

export function setSpell(state: TimersState, role: LaneRoleId, slot: Slot, key: SummonerKey): TimersState {
  const row = state.rows[role]
  const spells: [SummonerKey, SummonerKey] = [...row.spells]
  // Choisir le sort de l'autre emplacement revient à échanger les deux.
  if (spells[slot === 0 ? 1 : 0] === key) spells.reverse()
  else spells[slot] = key
  const next: TimersState = { ...state, rows: { ...state.rows, [role]: { ...row, spells } } }
  return clearTimer(clearTimer(next, timerId(role, 0)), timerId(role, 1))
}

export function setHaste(state: TimersState, role: LaneRoleId, patch: Partial<Pick<RowConfig, 'boots' | 'cosmic'>>): TimersState {
  return { ...state, rows: { ...state.rows, [role]: { ...state.rows[role], ...patch } } }
}

/** Nouvelle partie : chronos et horloge remis à zéro, sorts par défaut. */
export const resetTimers = (): TimersState => defaultTimers()

// ───────────────────────────── horloge de la partie ────────────────────────

export function setClock(state: TimersState, gameSec: number, now: number): TimersState {
  return { ...state, clock: { at: now, gameSec: Math.max(0, gameSec) } }
}

export const clearClock = (state: TimersState): TimersState => ({ ...state, clock: null })

/** Temps de jeu (secondes) à l'instant `t`. */
export const gameTimeAt = (clock: GameClock, t: number): number => Math.max(0, clock.gameSec + (t - clock.at) / 1000)

/** Temps de jeu auquel le sort revient, arrondi à la seconde inférieure (comme l'horloge du jeu). */
export const readyGameTime = (timer: RunningTimer, clock: GameClock): number => Math.floor(gameTimeAt(clock, timer.endsAt))

/** "14:35", "1435", "14 35", "14" (minutes) → secondes. Renvoie null si illisible. */
export function parseClock(input: string): number | null {
  const text = input.trim()
  let minutes: number
  let seconds: number
  const split = /^(\d{1,3})\s*[:.,h\s]\s*(\d{1,2})$/.exec(text)
  if (split) {
    minutes = Number(split[1])
    seconds = Number(split[2])
  } else if (/^\d{1,2}$/.test(text)) {
    minutes = Number(text)
    seconds = 0
  } else if (/^\d{3,5}$/.test(text)) {
    minutes = Number(text.slice(0, -2))
    seconds = Number(text.slice(-2))
  } else return null
  if (seconds > 59 || minutes > 180) return null
  return minutes * 60 + seconds
}

/** Texte à coller dans le chat : "mid flash 14:35". */
export function chatText(role: LaneRoleId, spell: SummonerKey, readyAtGameSec: number): string {
  return `${CHAT_ROLES[role]} ${CHAT_SPELLS[spell]} ${formatClock(readyAtGameSec)}`
}
