/**
 * Lectures dérivées des parties du joueur : erreurs récurrentes, objectifs tenus, garde-fou
 * anti-tilt, matchups pièges, bans personnels, courbe de winrate, patchs.
 *
 * Tout vient de ses propres données et des fiches : jamais de l'état d'une partie en cours.
 * Pur : ni stockage ni horloge implicite (`now` est toujours passé).
 */
import type { SheetRef } from '../data/app-types.ts'
import type { EnemyRole } from '../data/schema.ts'
import { matchupKey, played, winrate } from './state.ts'
import type { GameRecord, WinLoss } from './state.ts'

// ───────────────────────────── patchs ──────────────────────────────────────

/** "26.24" → [26, 24] ; null si illisible. */
function parsePatch(patch: string | null | undefined): [number, number] | null {
  const m = /^(\d{1,3})\.(\d{1,2})$/.exec(patch ?? '')
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** Vrai si `patch` est plus ancien que `current` (faux si l'un des deux est illisible). */
export function isOlderPatch(patch: string | null | undefined, current: string | null | undefined): boolean {
  const a = parsePatch(patch)
  const b = parsePatch(current)
  if (!a || !b) return false
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])
}

/** Parties jouées sur ce patch ou après. Une partie sans patch date d'avant. */
export const sincePatch = (games: readonly GameRecord[], patch: string): GameRecord[] =>
  games.filter((g) => g.patch !== undefined && !isOlderPatch(g.patch, patch))

// ───────────────────────────── erreurs récurrentes ─────────────────────────

/** Nombre de débriefs regardés pour les erreurs récurrentes. */
export const ERROR_WINDOW = 20
/** Une erreur est « récurrente » à partir de deux apparitions. */
export const ERROR_MIN_COUNT = 2

export interface ErrorCount {
  tag: string
  /** Nombre de parties (parmi `of`) où l'erreur apparaît. */
  count: number
}

export interface TopErrors {
  errors: ErrorCount[]
  /** Nombre de parties débriefées regardées (au plus `ERROR_WINDOW`). */
  of: number
}

/**
 * Les erreurs qui reviennent le plus dans les dernières parties débriefées (les plus récentes
 * d'abord en entrée). À égalité, la plus récente passe devant.
 */
export function topErrors(games: readonly GameRecord[], isError: (tag: string) => boolean, limit = 3, window = ERROR_WINDOW): TopErrors {
  const debriefed = games.filter((g) => g.tags !== undefined).slice(0, window)
  const counts = new Map<string, { count: number; last: number }>()
  debriefed.forEach((g, i) => {
    for (const tag of new Set(g.tags)) {
      if (!isError(tag)) continue
      const entry = counts.get(tag) ?? { count: 0, last: i }
      entry.count++
      counts.set(tag, entry)
    }
  })
  const errors = [...counts.entries()]
    .filter(([, e]) => e.count >= ERROR_MIN_COUNT)
    .sort((a, b) => b[1].count - a[1].count || a[1].last - b[1].last || (a[0] < b[0] ? -1 : 1))
    .slice(0, limit)
    .map(([tag, e]) => ({ tag, count: e.count }))
  return { errors, of: debriefed.length }
}

/** Nombre de parties débriefées. */
export const debriefCount = (games: readonly GameRecord[]): number => games.filter((g) => g.tags !== undefined).length

// ───────────────────────────── objectifs ───────────────────────────────────

export interface GoalStats {
  /** Parties où « Objectif tenu ? » a reçu une réponse. */
  answered: number
  kept: number
  /** Par objectif, du plus travaillé au moins travaillé. */
  byGoal: { goal: string; answered: number; kept: number }[]
}

export function goalStats(games: readonly GameRecord[]): GoalStats {
  const map = new Map<string, { answered: number; kept: number }>()
  let answered = 0
  let kept = 0
  for (const g of games) {
    if (!g.goal || g.goalKept === undefined) continue
    answered++
    if (g.goalKept) kept++
    const entry = map.get(g.goal) ?? { answered: 0, kept: 0 }
    entry.answered++
    if (g.goalKept) entry.kept++
    map.set(g.goal, entry)
  }
  const byGoal = [...map.entries()]
    .map(([goal, e]) => ({ goal, ...e }))
    .sort((a, b) => b.answered - a.answered || b.kept - a.kept || (a.goal < b.goal ? -1 : 1))
  return { answered, kept, byGoal }
}

// ───────────────────────────── garde-fou anti-tilt ─────────────────────────

const MINUTE = 60_000
/** Deux parties à moins de 2 h d'écart sont dans la même session. */
export const SESSION_GAP_MS = 120 * MINUTE
export const PAUSE_MS = 30 * MINUTE
/** Rappel au bout de 2 h 30 de session. */
export const LONG_SESSION_MS = 150 * MINUTE
/** Une partie est enregistrée à sa fin : la session a commencé environ une partie plus tôt. */
export const GAME_LENGTH_MS = 30 * MINUTE
/** La journée de jeu commence à 5 h : une session qui passe minuit compte pour la veille. */
export const DAY_START_HOUR = 5
export const STOP_LOSSES = 3

export type Guard =
  /** Trois défaites dans la journée. */
  | { kind: 'stop'; key: string; losses: number }
  /** Deux défaites de suite dans la session : pause jusqu'à `until`. */
  | { kind: 'pause'; key: string; until: number }
  /** Session longue : `minutes` de jeu estimées. */
  | { kind: 'long'; key: string; minutes: number }

/** Début de la journée de jeu (5 h du matin, heure locale) qui contient `now`. */
export function dayStart(now: number): number {
  const d = new Date(now)
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1)
  d.setHours(DAY_START_HOUR, 0, 0, 0)
  return d.getTime()
}

/** Parties de la session en cours (la plus récente d'abord), vide si la dernière date de plus de 2 h. */
export function currentSession(games: readonly GameRecord[], now: number): GameRecord[] {
  const first = games[0]
  if (!first || now - first.ts > SESSION_GAP_MS || first.ts > now + MINUTE) return []
  const session = [first]
  for (let i = 1; i < games.length; i++) {
    const g = games[i]!
    if (session.at(-1)!.ts - g.ts > SESSION_GAP_MS) break
    session.push(g)
  }
  return session
}

/**
 * Ce que le garde-fou doit dire maintenant, ou null. Les parties sont les plus récentes d'abord.
 * Priorité : arrêt pour la journée, puis pause, puis rappel de session longue.
 */
export function tiltGuard(games: readonly GameRecord[], now: number): Guard | null {
  const today = games.filter((g) => g.ts >= dayStart(now) && g.ts <= now + MINUTE)
  const losses = today.filter((g) => !g.win)
  const lastLoss = losses[0]
  if (losses.length >= STOP_LOSSES && lastLoss) return { kind: 'stop', key: `stop:${lastLoss.id}`, losses: losses.length }

  const session = currentSession(games, now)
  const [last, previous] = session
  if (last && previous && !last.win && !previous.win && now < last.ts + PAUSE_MS)
    return { kind: 'pause', key: `pause:${last.id}`, until: last.ts + PAUSE_MS }

  const oldest = session.at(-1)
  if (oldest && session.length >= 2) {
    const length = now - oldest.ts + GAME_LENGTH_MS
    if (length >= LONG_SESSION_MS) return { kind: 'long', key: `long:${oldest.id}`, minutes: Math.round(length / MINUTE) }
  }
  return null
}

// ───────────────────────────── matchup piège ───────────────────────────────

/** Seuils : au moins 3 parties, 2 défaites et moins de 40 % de victoires. */
export const TRAP_MIN_GAMES = 3
export const TRAP_MIN_LOSSES = 2
export const TRAP_MAX_RATE = 0.4

export interface TrapAlternative {
  champion: string
  /** Son bilan contre le même adversaire, s'il en a un. */
  record?: WinLoss
  /** Difficulté de sa fiche contre cet adversaire, s'il y en a une. */
  difficulty?: number
}

export interface TrapAlert {
  record: WinLoss
  /** Mes autres champions du rôle qui font mieux, les plus sûrs d'abord (au plus deux). */
  alternatives: TrapAlternative[]
}

export const isTrap = (record: WinLoss | undefined): record is WinLoss =>
  record !== undefined && played(record) >= TRAP_MIN_GAMES && record.losses >= TRAP_MIN_LOSSES && (winrate(record) ?? 1) < TRAP_MAX_RATE

/**
 * Alerte quand mon bilan contre cet adversaire est mauvais, avec les autres champions de mon rôle
 * qui s'en sortent mieux : d'abord d'après mon bilan, puis d'après la difficulté des fiches.
 */
export function trapAlert(input: {
  me: string
  role: EnemyRole
  enemy: string
  /** Mes autres champions du même rôle. */
  others: readonly string[]
  records: ReadonlyMap<string, WinLoss>
  sheets: readonly SheetRef[]
}): TrapAlert | null {
  const record = input.records.get(matchupKey(input.me, input.role, input.enemy))
  if (!isTrap(record)) return null
  const rate = winrate(record) ?? 0
  const sheetOf = (champion: string) => input.sheets.find((s) => s.me === champion && s.role === input.role && s.enemy === input.enemy)
  const mine = sheetOf(input.me)?.difficulty
  const alternatives: (TrapAlternative & { rank: number })[] = []
  for (const champion of input.others) {
    if (champion === input.me || champion === input.enemy) continue
    const theirs = input.records.get(matchupKey(champion, input.role, input.enemy))
    const sheet = sheetOf(champion)
    const alt: TrapAlternative = { champion }
    if (sheet) alt.difficulty = sheet.difficulty
    if (theirs && played(theirs) >= 2) {
      const r = winrate(theirs) ?? 0
      if (r <= rate || r < 0.5) continue
      alternatives.push({ ...alt, record: theirs, rank: 10 + r })
    } else if (sheet && (mine === undefined || sheet.difficulty < mine) && sheet.difficulty <= 3) {
      if (theirs) alt.record = theirs
      alternatives.push({ ...alt, rank: 5 - sheet.difficulty })
    }
  }
  alternatives.sort((a, b) => b.rank - a.rank || (a.champion < b.champion ? -1 : 1))
  return { record, alternatives: alternatives.slice(0, 2).map(({ rank: _rank, ...alt }) => alt) }
}

// ───────────────────────────── bans personnels ─────────────────────────────

export interface BanSource {
  kind: 'guide' | 'sheet' | 'record'
  /** Pour `guide` : la raison du guide. Pour `record` : le bilan. */
  why?: string
  record?: WinLoss
}

export interface PersonalBan {
  champion: string
  score: number
  sources: BanSource[]
}

/**
 * Un à trois bans pour un de mes champions, avec leur provenance : les bans de son guide, ses
 * fiches « très dur » et ses pires matchups enregistrés.
 */
export function personalBans(input: {
  champion: string
  guideBans: readonly { champion: string; why: string }[]
  sheets: readonly SheetRef[]
  records: ReadonlyMap<string, WinLoss>
  exclude?: readonly string[]
  limit?: number
}): PersonalBan[] {
  const map = new Map<string, PersonalBan>()
  const add = (champion: string, points: number, source: BanSource) => {
    if (champion === input.champion || input.exclude?.includes(champion)) return
    const entry = map.get(champion) ?? { champion, score: 0, sources: [] }
    entry.score += points
    entry.sources.push(source)
    map.set(champion, entry)
  }
  input.guideBans.forEach((ban, i) => add(ban.champion, 3 - i * 0.25, { kind: 'guide', why: ban.why }))
  for (const sheet of input.sheets) if (sheet.me === input.champion && sheet.difficulty === 5) add(sheet.enemy, 2, { kind: 'sheet' })
  // Mon bilan : par adversaire (en botlane, l'ADC et le support adverses comptent chacun).
  const prefix = `${input.champion}/`
  for (const [key, record] of input.records) {
    if (!key.startsWith(prefix) || played(record) < 2 || record.losses <= record.wins) continue
    const enemy = key.split('/')[2]
    if (enemy) add(enemy, 1.25 * (record.losses - record.wins) + (winrate(record)! < 0.34 ? 1 : 0), { kind: 'record', record })
  }
  return [...map.values()].sort((a, b) => b.score - a.score || (a.champion < b.champion ? -1 : 1)).slice(0, input.limit ?? 3)
}

// ───────────────────────────── courbe de progression ───────────────────────

export const ROLLING_WINDOW = 20
/** La courbe commence à la 5e partie : avant, un winrate ne veut rien dire. */
export const ROLLING_MIN = 5

export interface RollingPoint {
  /** Rang de la partie (1 = la plus ancienne). */
  n: number
  ts: number
  /** Winrate des `window` dernières parties jusqu'à celle-ci, entre 0 et 1. */
  rate: number
  /** Nombre de parties dans la fenêtre. */
  window: number
}

/** Winrate glissant sur les 20 dernières parties, de la plus ancienne à la plus récente. */
export function rollingWinrate(games: readonly GameRecord[], window = ROLLING_WINDOW, min = ROLLING_MIN): RollingPoint[] {
  const chrono = [...games].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
  const points: RollingPoint[] = []
  let wins = 0
  chrono.forEach((g, i) => {
    if (g.win) wins++
    const out = chrono[i - window]
    if (out?.win) wins--
    const size = Math.min(i + 1, window)
    if (i + 1 >= min) points.push({ n: i + 1, ts: g.ts, rate: wins / size, window: size })
  })
  return points
}

export interface GoalSuggestion {
  goal: string
  /** L'erreur récurrente d'où vient la suggestion. */
  tag: string
  count: number
  of: number
}

/**
 * Objectifs suggérés par les erreurs récurrentes, du périmètre le plus précis au plus large
 * (ce matchup, puis ce champion, puis tout), sans doublon.
 */
export function suggestGoals(scopes: readonly TopErrors[], goalOf: (tag: string) => string | undefined, limit = 3): GoalSuggestion[] {
  const out: GoalSuggestion[] = []
  for (const scope of scopes)
    for (const e of scope.errors) {
      const goal = goalOf(e.tag)
      if (!goal || out.some((s) => s.goal === goal)) continue
      out.push({ goal, tag: e.tag, count: e.count, of: scope.of })
    }
  return out.slice(0, limit)
}
