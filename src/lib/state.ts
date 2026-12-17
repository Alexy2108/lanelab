/**
 * Données personnelles : parties jouées, favoris, progression du quiz, bilans d'après-game.
 *
 * Tout est pensé pour une future synchro téléphone + PC :
 * - chaque enregistrement a un id stable et un `updatedAt` ;
 * - une suppression est une pierre tombale (`deleted: true`), jamais un trou ;
 * - les ensembles (favoris) sont des maps avec horodatage ;
 * - `mergeStates(a, b)` est pur, commutatif et idempotent (dernière écriture gagnante, par enregistrement).
 *
 * Ce module est pur : pas de localStorage, pas d'horloge implicite (`now` est toujours passé).
 */
import type { EnemyRole } from '../data/schema.ts'

export const STATE_VERSION = 1

export interface Enemies {
  mid?: string
  adc?: string
  support?: string
}

export interface GameRecord {
  id: string
  /** Date de la partie (ms). */
  ts: number
  me: string
  enemies: Enemies
  win: boolean
  updatedAt: number
  deleted?: boolean
}

/** Appartenance à un ensemble (favoris) : `on: false` est une pierre tombale. */
export interface Flag {
  on: boolean
  updatedAt: number
}

/** Dernière ouverture d'une fiche. */
export interface Recent {
  ts: number
  updatedAt: number
}

export type Box = 1 | 2 | 3 | 4 | 5

/** Progression d'une carte de quiz (boîtes de Leitner). */
export interface CardProgress {
  box: Box
  /** Date à partir de laquelle la carte est à revoir (ms). */
  due: number
  seen: number
  known: number
  updatedAt: number
}

/** Bilan d'après-game enregistré. */
export interface Review {
  id: string
  ts: number
  /** Partie liée, si une partie venait d'être enregistrée. */
  gameId?: string
  /** Réponses : id de question → index de la réponse choisie. */
  answers: Record<string, number>
  updatedAt: number
  deleted?: boolean
}

export interface StoredState {
  version: typeof STATE_VERSION
  games: Record<string, GameRecord>
  /** Clé de matchup ("Katarina/mid/Ahri") → favori. */
  favorites: Record<string, Flag>
  /** Clé de matchup → dernière ouverture. */
  recents: Record<string, Recent>
  /** Id de carte → progression. */
  cards: Record<string, CardProgress>
  reviews: Record<string, Review>
}

export const emptyState = (): StoredState => ({
  version: STATE_VERSION,
  games: {},
  favorites: {},
  recents: {},
  cards: {},
  reviews: {},
})

// ───────────────────────────── clés ────────────────────────────────────────

export const matchupKey = (me: string, role: EnemyRole, enemy: string): string => `${me}/${role}/${enemy}`

export function parseMatchupKey(key: string): { me: string; role: EnemyRole; enemy: string } | null {
  const [me, role, enemy] = key.split('/')
  if (!me || !enemy || (role !== 'mid' && role !== 'adc' && role !== 'support')) return null
  return { me, role, enemy }
}

/** Les matchups concernés par une partie (deux en botlane : ADC et support adverses). */
export function gameMatchupKeys(game: Pick<GameRecord, 'me' | 'enemies'>): string[] {
  const keys: string[] = []
  for (const role of ['mid', 'adc', 'support'] as const) {
    const enemy = game.enemies[role]
    if (enemy) keys.push(matchupKey(game.me, role, enemy))
  }
  return keys
}

export function newId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

// ───────────────────────────── fusion ──────────────────────────────────────

/** JSON à clés triées : sert à départager deux écritures simultanées de façon déterministe. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Dernière écriture gagnante ; à égalité, choix déterministe pour que la fusion reste commutative. */
function newer<T extends { updatedAt: number }>(a: T, b: T): T {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b
  return stable(a) >= stable(b) ? a : b
}

function mergeMaps<T extends { updatedAt: number }>(a: Record<string, T>, b: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = { ...a }
  for (const [key, value] of Object.entries(b)) {
    const mine = out[key]
    out[key] = mine === undefined ? value : newer(mine, value)
  }
  return out
}

/**
 * Fusionne deux états (import d'un fichier aujourd'hui, synchro entre appareils demain).
 * Aucun doublon possible : chaque enregistrement est identifié par son id.
 */
export function mergeStates(a: StoredState, b: StoredState): StoredState {
  return {
    version: STATE_VERSION,
    games: mergeMaps(a.games, b.games),
    favorites: mergeMaps(a.favorites, b.favorites),
    recents: mergeMaps(a.recents, b.recents),
    cards: mergeMaps(a.cards, b.cards),
    reviews: mergeMaps(a.reviews, b.reviews),
  }
}

// ───────────────────────────── migration et nettoyage ──────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80

function cleanEnemies(v: unknown): Enemies {
  const out: Enemies = {}
  if (!isObject(v)) return out
  for (const role of ['mid', 'adc', 'support'] as const) if (isId(v[role])) out[role] = v[role]
  return out
}

function cleanGame(v: unknown): GameRecord | null {
  if (!isObject(v) || !isId(v.id) || !isId(v.me) || !isTime(v.ts) || typeof v.win !== 'boolean') return null
  const game: GameRecord = {
    id: v.id, ts: v.ts, me: v.me, enemies: cleanEnemies(v.enemies), win: v.win,
    updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts,
  }
  if (v.deleted === true) game.deleted = true
  return game
}

function cleanFlag(v: unknown): Flag | null {
  if (!isObject(v) || typeof v.on !== 'boolean' || !isTime(v.updatedAt)) return null
  return { on: v.on, updatedAt: v.updatedAt }
}

function cleanRecent(v: unknown): Recent | null {
  if (!isObject(v) || !isTime(v.ts)) return null
  return { ts: v.ts, updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts }
}

function cleanCard(v: unknown): CardProgress | null {
  if (!isObject(v) || !isTime(v.due) || !isTime(v.updatedAt)) return null
  const box = Number(v.box)
  if (!Number.isInteger(box) || box < 1 || box > 5) return null
  return { box: box as Box, due: v.due, seen: isTime(v.seen) ? v.seen : 1, known: isTime(v.known) ? v.known : 0, updatedAt: v.updatedAt }
}

function cleanReview(v: unknown): Review | null {
  if (!isObject(v) || !isId(v.id) || !isTime(v.ts)) return null
  const answers: Record<string, number> = {}
  if (isObject(v.answers)) for (const [q, a] of Object.entries(v.answers)) if (Number.isInteger(a) && (a as number) >= 0) answers[q] = a as number
  const review: Review = { id: v.id, ts: v.ts, answers, updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts }
  if (isId(v.gameId)) review.gameId = v.gameId
  if (v.deleted === true) review.deleted = true
  return review
}

function cleanMap<T>(v: unknown, clean: (x: unknown) => T | null, keyOf?: (x: T) => string): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObject(v)) return out
  for (const [key, raw] of Object.entries(v)) {
    const value = clean(raw)
    if (value !== null) out[keyOf ? keyOf(value) : key] = value
  }
  return out
}

/**
 * Format 0 (préversion) : `games` et `reviews` étaient des tableaux, `favorites` une liste de clés.
 * On le convertit en maps horodatées.
 */
function migrateV0(raw: Record<string, unknown>, now: number): Record<string, unknown> {
  const toMap = (v: unknown) =>
    Array.isArray(v) ? Object.fromEntries(v.filter(isObject).map((x, i) => [isId(x.id) ? x.id : `legacy-${i}`, x])) : v
  const favorites = Array.isArray(raw.favorites)
    ? Object.fromEntries(raw.favorites.filter(isId).map((key) => [key, { on: true, updatedAt: now }]))
    : raw.favorites
  return { ...raw, version: 1, games: toMap(raw.games), reviews: toMap(raw.reviews), favorites }
}

/**
 * Transforme n'importe quelle valeur lue (localStorage, fichier importé) en état valide.
 * Ne lève jamais : ce qui est illisible est ignoré.
 */
export function migrate(raw: unknown, now: number = Date.now()): StoredState {
  if (!isObject(raw)) return emptyState()
  let data = raw
  const version = typeof data.version === 'number' ? data.version : 0
  if (version < 1) data = migrateV0(data, now)
  // Une version plus récente que celle de l'app : on lit ce qu'on comprend, sans rien casser.
  return {
    version: STATE_VERSION,
    games: cleanMap(data.games, cleanGame, (g) => g.id),
    favorites: cleanMap(data.favorites, cleanFlag),
    recents: cleanMap(data.recents, cleanRecent),
    cards: cleanMap(data.cards, cleanCard),
    reviews: cleanMap(data.reviews, cleanReview, (r) => r.id),
  }
}

// ───────────────────────────── export / import ─────────────────────────────

export interface ExportFile {
  app: 'lanelab'
  kind: 'export'
  version: typeof STATE_VERSION
  exportedAt: string
  state: StoredState
}

export function toExportFile(state: StoredState, now: number): ExportFile {
  return { app: 'lanelab', kind: 'export', version: STATE_VERSION, exportedAt: new Date(now).toISOString(), state }
}

/** Lit un fichier d'export (ou un état brut). Renvoie null si ce n'est pas du Lanelab. */
export function parseImport(text: string, now: number = Date.now()): StoredState | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(raw)) return null
  const inner = isObject(raw.state) ? raw.state : raw
  if (!('games' in inner) && !('favorites' in inner) && !('cards' in inner) && !('reviews' in inner)) return null
  return migrate(inner, now)
}

/** Ce qu'un import apporterait : sert au message de confirmation. */
export function countNew(current: StoredState, incoming: StoredState): { games: number; favorites: number; cards: number; reviews: number } {
  const fresh = <T extends { updatedAt: number }>(a: Record<string, T>, b: Record<string, T>) =>
    Object.entries(b).filter(([k, v]) => a[k] === undefined || newer(a[k], v) !== a[k]).length
  return {
    games: fresh(current.games, incoming.games),
    favorites: fresh(current.favorites, incoming.favorites),
    cards: fresh(current.cards, incoming.cards),
    reviews: fresh(current.reviews, incoming.reviews),
  }
}

// ───────────────────────────── actions (pures) ─────────────────────────────

export function addGame(
  state: StoredState,
  game: { me: string; enemies: Enemies; win: boolean; ts?: number },
  now: number,
  id: string = newId(),
): StoredState {
  const record: GameRecord = { id, ts: game.ts ?? now, me: game.me, enemies: { ...game.enemies }, win: game.win, updatedAt: now }
  return { ...state, games: { ...state.games, [id]: record } }
}

export function deleteGame(state: StoredState, id: string, now: number): StoredState {
  const game = state.games[id]
  if (!game || game.deleted) return state
  return { ...state, games: { ...state.games, [id]: { ...game, deleted: true, updatedAt: now } } }
}

export function restoreGame(state: StoredState, id: string, now: number): StoredState {
  const game = state.games[id]
  if (!game || !game.deleted) return state
  const { deleted: _deleted, ...rest } = game
  return { ...state, games: { ...state.games, [id]: { ...rest, updatedAt: now } } }
}

export const isFavorite = (state: StoredState, key: string): boolean => state.favorites[key]?.on === true

export function toggleFavorite(state: StoredState, key: string, now: number): StoredState {
  return { ...state, favorites: { ...state.favorites, [key]: { on: !isFavorite(state, key), updatedAt: now } } }
}

export function touchRecent(state: StoredState, key: string, now: number): StoredState {
  return { ...state, recents: { ...state.recents, [key]: { ts: now, updatedAt: now } } }
}

export function setCard(state: StoredState, cardId: string, progress: CardProgress): StoredState {
  return { ...state, cards: { ...state.cards, [cardId]: progress } }
}

export function saveReview(
  state: StoredState,
  review: { answers: Record<string, number>; gameId?: string },
  now: number,
  id: string = newId(),
): StoredState {
  const record: Review = { id, ts: now, answers: { ...review.answers }, updatedAt: now }
  if (review.gameId) record.gameId = review.gameId
  return { ...state, reviews: { ...state.reviews, [id]: record } }
}

export function deleteReview(state: StoredState, id: string, now: number): StoredState {
  const review = state.reviews[id]
  if (!review || review.deleted) return state
  return { ...state, reviews: { ...state.reviews, [id]: { ...review, deleted: true, updatedAt: now } } }
}

/** Annule la suppression d'un bilan (bouton « Annuler » du message). */
export function restoreReview(state: StoredState, id: string, now: number): StoredState {
  const review = state.reviews[id]
  if (!review || !review.deleted) return state
  const { deleted: _deleted, ...rest } = review
  return { ...state, reviews: { ...state.reviews, [id]: { ...rest, updatedAt: now } } }
}

// ───────────────────────────── lectures ────────────────────────────────────

export interface WinLoss {
  wins: number
  losses: number
}

export const played = (r: WinLoss): number => r.wins + r.losses
/** Winrate entre 0 et 1, ou null sans partie. */
export const winrate = (r: WinLoss): number | null => (played(r) === 0 ? null : r.wins / played(r))

/** Parties non supprimées, de la plus récente à la plus ancienne. */
export function liveGames(state: StoredState): GameRecord[] {
  return Object.values(state.games)
    .filter((g) => !g.deleted)
    .sort((a, b) => b.ts - a.ts || (a.id < b.id ? 1 : -1))
}

export function liveReviews(state: StoredState): Review[] {
  return Object.values(state.reviews)
    .filter((r) => !r.deleted)
    .sort((a, b) => b.ts - a.ts)
}

export function tally(games: readonly GameRecord[]): WinLoss {
  let wins = 0
  for (const g of games) if (g.win) wins++
  return { wins, losses: games.length - wins }
}

/** Bilan par matchup. Une partie de botlane compte pour l'ADC adverse ET pour le support adverse. */
export function recordsByMatchup(games: readonly GameRecord[]): Map<string, WinLoss> {
  const map = new Map<string, WinLoss>()
  for (const g of games) {
    for (const key of gameMatchupKeys(g)) {
      const r = map.get(key) ?? { wins: 0, losses: 0 }
      if (g.win) r.wins++
      else r.losses++
      map.set(key, r)
    }
  }
  return map
}

export function recordsByChampion(games: readonly GameRecord[]): Map<string, WinLoss> {
  const map = new Map<string, WinLoss>()
  for (const g of games) {
    const r = map.get(g.me) ?? { wins: 0, losses: 0 }
    if (g.win) r.wins++
    else r.losses++
    map.set(g.me, r)
  }
  return map
}

/** Parties d'un matchup donné, de la plus récente à la plus ancienne. */
export function gamesForMatchup(games: readonly GameRecord[], key: string): GameRecord[] {
  return games.filter((g) => gameMatchupKeys(g).includes(key))
}

/** Parties d'une lane de botlane précise (même ADC et même support adverses, s'ils sont donnés). */
export function gamesForLane(games: readonly GameRecord[], me: string, enemies: Enemies): GameRecord[] {
  return games.filter(
    (g) =>
      g.me === me &&
      (['mid', 'adc', 'support'] as const).every((role) => enemies[role] === undefined || g.enemies[role] === enemies[role]),
  )
}

/** Clés de matchup favorites, de la plus récente à la plus ancienne. */
export function favoriteKeys(state: StoredState): string[] {
  return Object.entries(state.favorites)
    .filter(([, f]) => f.on)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .map(([key]) => key)
}

/** Clés des fiches ouvertes récemment, de la plus récente à la plus ancienne. */
export function recentKeys(state: StoredState, limit = 12): string[] {
  return Object.entries(state.recents)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, limit)
    .map(([key]) => key)
}
