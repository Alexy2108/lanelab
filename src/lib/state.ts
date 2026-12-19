/**
 * Données personnelles : parties jouées (et leur débrief), favoris, progression du quiz, bilans
 * d'après-game, notes de matchup, rangs notés à la main, objectif de la prochaine partie.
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

export const STATE_VERSION = 2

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
  /** Patch du contenu quand la partie a été enregistrée ("26.24"). Absent : partie d'avant la version 2. */
  patch?: string
  /**
   * Débrief express : ids des erreurs (et du point positif) choisis après la partie.
   * Tableau vide : débrief fait, rien à signaler. Absent : pas de débrief.
   */
  tags?: string[]
  /** Une ligne écrite au débrief. */
  note?: string
  /** Objectif choisi avant la partie (id de `GOALS`). */
  goal?: string
  /** Réponse à « Objectif tenu ? ». Absent : pas répondu. */
  goalKept?: boolean
}

/** Note personnelle sur un matchup, datée et marquée du patch où elle a été écrite. */
export interface Note {
  id: string
  /** Clé du matchup ("Katarina/mid/Ahri"). */
  key: string
  text: string
  /** Date d'écriture (ms). Une modification ne la change pas. */
  ts: number
  patch?: string
  updatedAt: number
  deleted?: boolean
}

/** Paliers de classement, du plus bas au plus haut. */
export const TIERS = ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'] as const
export type Tier = (typeof TIERS)[number]
export type Division = 1 | 2 | 3 | 4

/** Rang noté à la main (après une partie ou dans le suivi). */
export interface RankEntry {
  id: string
  ts: number
  tier: Tier
  /** IV = 4, I = 1. Toujours 1 à partir de Maître. */
  div: Division
  lp: number
  /** Partie après laquelle le rang a été noté. */
  gameId?: string
  updatedAt: number
  deleted?: boolean
}

/** Objectif de la prochaine partie (un seul à la fois). `id: null` : aucun. */
export interface GoalState {
  id: string | null
  updatedAt: number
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
  /** Id de note → note. */
  notes: Record<string, Note>
  /** Id → rang noté. */
  ranks: Record<string, RankEntry>
  goal: GoalState
}

export const emptyState = (): StoredState => ({
  version: STATE_VERSION,
  games: {},
  favorites: {},
  recents: {},
  cards: {},
  reviews: {},
  notes: {},
  ranks: {},
  goal: { id: null, updatedAt: 0 },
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
    notes: mergeMaps(a.notes, b.notes),
    ranks: mergeMaps(a.ranks, b.ranks),
    goal: newer(a.goal, b.goal),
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

const isPatch = (v: unknown): v is string => typeof v === 'string' && /^\d{1,3}\.\d{1,2}$/.test(v)
/** Texte libre : nettoyé, borné, null s'il est vide. */
function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const text = v.trim().slice(0, max)
  return text.length > 0 ? text : null
}
/** Au plus 3 erreurs et 1 point positif : 6 par sécurité, sans doublon. */
export const MAX_TAGS = 6
export const NOTE_MAX = 2000
export const DEBRIEF_NOTE_MAX = 160

function cleanGame(v: unknown): GameRecord | null {
  if (!isObject(v) || !isId(v.id) || !isId(v.me) || !isTime(v.ts) || typeof v.win !== 'boolean') return null
  const game: GameRecord = {
    id: v.id, ts: v.ts, me: v.me, enemies: cleanEnemies(v.enemies), win: v.win,
    updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts,
  }
  if (v.deleted === true) game.deleted = true
  if (isPatch(v.patch)) game.patch = v.patch
  if (Array.isArray(v.tags)) game.tags = [...new Set(v.tags.filter(isId))].slice(0, MAX_TAGS)
  const note = cleanText(v.note, DEBRIEF_NOTE_MAX)
  if (note) game.note = note
  if (isId(v.goal)) {
    game.goal = v.goal
    if (typeof v.goalKept === 'boolean') game.goalKept = v.goalKept
  }
  return game
}

function cleanNote(v: unknown): Note | null {
  if (!isObject(v) || !isId(v.id) || !isTime(v.ts) || typeof v.key !== 'string' || !parseMatchupKey(v.key)) return null
  const text = cleanText(v.text, NOTE_MAX)
  if (!text) return null
  const note: Note = { id: v.id, key: v.key, text, ts: v.ts, updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts }
  if (isPatch(v.patch)) note.patch = v.patch
  if (v.deleted === true) note.deleted = true
  return note
}

const isTier = (v: unknown): v is Tier => typeof v === 'string' && (TIERS as readonly string[]).includes(v)
/** À partir de Maître, il n'y a plus de division. */
export const hasDivisions = (tier: Tier): boolean => TIERS.indexOf(tier) < TIERS.indexOf('master')

function cleanRank(v: unknown): RankEntry | null {
  if (!isObject(v) || !isId(v.id) || !isTime(v.ts) || !isTier(v.tier)) return null
  const div = Number(v.div)
  const lp = Number(v.lp)
  if (!Number.isInteger(lp) || lp < 0 || lp > 5000) return null
  const rank: RankEntry = {
    id: v.id, ts: v.ts, tier: v.tier,
    div: hasDivisions(v.tier) && Number.isInteger(div) && div >= 1 && div <= 4 ? (div as Division) : 1,
    lp: hasDivisions(v.tier) ? Math.min(lp, 100) : lp,
    updatedAt: isTime(v.updatedAt) ? v.updatedAt : v.ts,
  }
  if (isId(v.gameId)) rank.gameId = v.gameId
  if (v.deleted === true) rank.deleted = true
  return rank
}

function cleanGoal(v: unknown): GoalState {
  if (!isObject(v) || !isTime(v.updatedAt)) return { id: null, updatedAt: 0 }
  return { id: isId(v.id) ? v.id : null, updatedAt: v.updatedAt }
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
  // Version 1 → 2 : rien à convertir, les nouveautés (débrief, patch, notes, rangs, objectif) sont
  // facultatives ; les parties gardées sans patch comptent comme « avant ».
  // Une version plus récente que celle de l'app : on lit ce qu'on comprend, sans rien casser.
  return {
    version: STATE_VERSION,
    games: cleanMap(data.games, cleanGame, (g) => g.id),
    favorites: cleanMap(data.favorites, cleanFlag),
    recents: cleanMap(data.recents, cleanRecent),
    cards: cleanMap(data.cards, cleanCard),
    reviews: cleanMap(data.reviews, cleanReview, (r) => r.id),
    notes: cleanMap(data.notes, cleanNote, (n) => n.id),
    ranks: cleanMap(data.ranks, cleanRank, (r) => r.id),
    goal: cleanGoal(data.goal),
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
  if (!['games', 'favorites', 'cards', 'reviews', 'notes', 'ranks'].some((k) => k in inner)) return null
  return migrate(inner, now)
}

export interface ImportCount {
  games: number
  favorites: number
  cards: number
  reviews: number
  notes: number
  ranks: number
}

/** Ce qu'un import apporterait : sert au message de confirmation. */
export function countNew(current: StoredState, incoming: StoredState): ImportCount {
  const fresh = <T extends { updatedAt: number }>(a: Record<string, T>, b: Record<string, T>) =>
    Object.entries(b).filter(([k, v]) => a[k] === undefined || newer(a[k], v) !== a[k]).length
  return {
    games: fresh(current.games, incoming.games),
    favorites: fresh(current.favorites, incoming.favorites),
    cards: fresh(current.cards, incoming.cards),
    reviews: fresh(current.reviews, incoming.reviews),
    notes: fresh(current.notes, incoming.notes),
    ranks: fresh(current.ranks, incoming.ranks),
  }
}

// ───────────────────────────── actions (pures) ─────────────────────────────

export function addGame(
  state: StoredState,
  game: { me: string; enemies: Enemies; win: boolean; ts?: number; patch?: string | null; goal?: string | null },
  now: number,
  id: string = newId(),
): StoredState {
  const record: GameRecord = { id, ts: game.ts ?? now, me: game.me, enemies: { ...game.enemies }, win: game.win, updatedAt: now }
  if (game.patch) record.patch = game.patch
  if (game.goal) record.goal = game.goal
  return { ...state, games: { ...state.games, [id]: record } }
}

export interface Debrief {
  tags: readonly string[]
  note?: string
  /** Seulement si la partie avait un objectif. */
  goalKept?: boolean | undefined
}

/** Enregistre (ou corrige) le débrief d'une partie. */
export function setDebrief(state: StoredState, id: string, debrief: Debrief, now: number): StoredState {
  const game = state.games[id]
  if (!game) return state
  const { note: _note, goalKept: _kept, ...rest } = game
  const next: GameRecord = { ...rest, tags: [...new Set(debrief.tags)].slice(0, MAX_TAGS), updatedAt: now }
  const note = cleanText(debrief.note, DEBRIEF_NOTE_MAX)
  if (note) next.note = note
  if (next.goal && debrief.goalKept !== undefined) next.goalKept = debrief.goalKept
  return { ...state, games: { ...state.games, [id]: next } }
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

export function addNote(state: StoredState, note: { key: string; text: string; patch?: string | null }, now: number, id: string = newId()): StoredState {
  const text = cleanText(note.text, NOTE_MAX)
  if (!text) return state
  const record: Note = { id, key: note.key, text, ts: now, updatedAt: now }
  if (note.patch) record.patch = note.patch
  return { ...state, notes: { ...state.notes, [id]: record } }
}

/** Corrige le texte d'une note ; un texte vide la supprime. */
export function editNote(state: StoredState, id: string, text: string, now: number): StoredState {
  const note = state.notes[id]
  if (!note || note.deleted) return state
  const clean = cleanText(text, NOTE_MAX)
  if (!clean) return deleteNote(state, id, now)
  if (clean === note.text) return state
  return { ...state, notes: { ...state.notes, [id]: { ...note, text: clean, updatedAt: now } } }
}

export function deleteNote(state: StoredState, id: string, now: number): StoredState {
  const note = state.notes[id]
  if (!note || note.deleted) return state
  return { ...state, notes: { ...state.notes, [id]: { ...note, deleted: true, updatedAt: now } } }
}

export function restoreNote(state: StoredState, id: string, now: number): StoredState {
  const note = state.notes[id]
  if (!note || !note.deleted) return state
  const { deleted: _deleted, ...rest } = note
  return { ...state, notes: { ...state.notes, [id]: { ...rest, updatedAt: now } } }
}

/** Choisit l'objectif de la prochaine partie (null : aucun). */
export function setGoal(state: StoredState, id: string | null, now: number): StoredState {
  if (state.goal.id === id) return state
  return { ...state, goal: { id, updatedAt: now } }
}

/**
 * Note un rang. Avec `gameId`, le rang déjà noté pour cette partie est remplacé (même id) :
 * corriger un débrief ne crée pas de doublon.
 */
export function setRank(
  state: StoredState,
  rank: { tier: Tier; div: Division; lp: number; gameId?: string; ts?: number },
  now: number,
  id: string = newId(),
): StoredState {
  const existing = rank.gameId ? Object.values(state.ranks).find((r) => r.gameId === rank.gameId) : undefined
  const key = existing?.id ?? id
  const record = cleanRank({ id: key, ts: existing?.ts ?? rank.ts ?? now, tier: rank.tier, div: rank.div, lp: rank.lp, gameId: rank.gameId, updatedAt: now })
  if (!record) return state
  return { ...state, ranks: { ...state.ranks, [key]: record } }
}

export function deleteRank(state: StoredState, id: string, now: number): StoredState {
  const rank = state.ranks[id]
  if (!rank || rank.deleted) return state
  return { ...state, ranks: { ...state.ranks, [id]: { ...rank, deleted: true, updatedAt: now } } }
}

export function restoreRank(state: StoredState, id: string, now: number): StoredState {
  const rank = state.ranks[id]
  if (!rank || !rank.deleted) return state
  const { deleted: _deleted, ...rest } = rank
  return { ...state, ranks: { ...state.ranks, [id]: { ...rest, updatedAt: now } } }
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

/** Notes non supprimées, de la plus récente à la plus ancienne (date d'écriture). */
export function liveNotes(state: StoredState): Note[] {
  return Object.values(state.notes)
    .filter((n) => !n.deleted)
    .sort((a, b) => b.ts - a.ts || (a.id < b.id ? 1 : -1))
}

/** Notes d'un ou plusieurs matchups. */
export function notesFor(state: StoredState, keys: readonly string[]): Note[] {
  return liveNotes(state).filter((n) => keys.includes(n.key))
}

/** Clés des matchups qui ont au moins une note. */
export function notedKeys(state: StoredState): Set<string> {
  return new Set(liveNotes(state).map((n) => n.key))
}

/** Rangs notés, du plus ancien au plus récent. */
export function liveRanks(state: StoredState): RankEntry[] {
  return Object.values(state.ranks)
    .filter((r) => !r.deleted)
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
}

/** Rang noté après une partie, s'il y en a un. */
export const rankForGame = (state: StoredState, gameId: string): RankEntry | undefined =>
  Object.values(state.ranks).find((r) => r.gameId === gameId && !r.deleted)

/**
 * Valeur continue d'un rang, pour une courbe : 100 points par division, 400 par palier.
 * Fer IV 0 LP = 0, Or IV 0 LP = 1200, Maître 0 LP = 2800 ; au-delà, les LP s'ajoutent.
 */
export function rankValue(rank: Pick<RankEntry, 'tier' | 'div' | 'lp'>): number {
  const tier = TIERS.indexOf(rank.tier)
  if (!hasDivisions(rank.tier)) return TIERS.indexOf('master') * 400 + rank.lp
  return tier * 400 + (4 - rank.div) * 100 + Math.min(100, rank.lp)
}

/** Inverse de rankValue pour un repère d'axe : le palier et la division où tombe une valeur. */
export function rankAt(value: number): { tier: Tier; div: Division; lp: number } {
  const master = TIERS.indexOf('master') * 400
  if (value >= master) return { tier: 'master', div: 1, lp: Math.round(value - master) }
  const v = Math.max(0, value)
  const tier = TIERS[Math.floor(v / 400)]!
  const step = Math.floor((v % 400) / 100)
  return { tier, div: (4 - step) as Division, lp: Math.round(v % 100) }
}
