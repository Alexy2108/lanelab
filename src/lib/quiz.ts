/**
 * Quiz : cartes tirées du contenu et planification par boîtes de Leitner.
 * Pur : ni stockage ni horloge implicite.
 */
import type { ChampionBundle } from '../data/app-types.ts'
import type { EnemyRole, Lesson } from '../data/schema.ts'
import { de, formatCooldown } from './format.ts'
import { matchupKey } from './state.ts'
import type { Box, CardProgress } from './state.ts'

export interface Card {
  /** Id stable : la progression y est attachée. */
  id: string
  q: string
  a: string
  /** D'où vient la carte, affiché en petit ("Katarina contre Ahri"). */
  context: string
  kind: 'sheet' | 'guide' | 'lesson' | 'generated'
  /** Mon champion concerné (fiches et guides). */
  champion?: string
  /** Clé du matchup concerné (fiches). */
  matchup?: string
  lesson?: string
}

/** Hachage court et stable d'un texte (FNV-1a 32 bits, base 36). */
export function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

const ROLE_SUFFIX: Record<EnemyRole, string> = { mid: '', adc: '', support: ' (support)' }

/** Cartes d'un de mes champions : quiz du guide, quiz des fiches et cartes générées depuis les données. */
export function cardsFromBundle(bundle: ChampionBundle, nameOf: (id: string) => string): Card[] {
  const cards: Card[] = []
  const me = nameOf(bundle.id)
  if (bundle.guide) {
    for (const qa of bundle.guide.quiz)
      cards.push({ id: `g:${bundle.id}:${hash(qa.q)}`, q: qa.q, a: qa.a, context: `Guide ${me}`, kind: 'guide', champion: bundle.id })
  }
  for (const sheet of bundle.sheets) {
    const key = matchupKey(sheet.me, sheet.role, sheet.enemy)
    const enemy = nameOf(sheet.enemy)
    const context = `${me} contre ${enemy}${ROLE_SUFFIX[sheet.role]}`
    const base = { context, champion: bundle.id, matchup: key }
    for (const qa of sheet.quiz) cards.push({ ...base, id: `s:${key}:${hash(qa.q)}`, q: qa.q, a: qa.a, kind: 'sheet' })
    cards.push({
      ...base, id: `x:danger:${key}`, kind: 'generated',
      q: `Avec ${me}, que dois-tu respecter absolument contre ${enemy}${ROLE_SUFFIX[sheet.role]} ?`, a: sheet.danger,
    })
    cards.push({
      ...base, id: `x:window:${key}`, kind: 'generated',
      q: `Avec ${me} contre ${enemy}${ROLE_SUFFIX[sheet.role]}, quand peux-tu trade ou all-in ?`, a: sheet.window,
    })
    const kit = bundle.kits[sheet.enemy]
    for (const tracked of sheet.track) {
      const spell = kit?.spells.find((s) => s.key === tracked.key)
      const cooldown = formatCooldown(spell?.cooldown)
      if (!spell || !cooldown) continue
      cards.push({
        ...base, id: `x:cd:${key}:${tracked.key}`, kind: 'generated',
        q: `Quel est le cooldown de ${spell.name} (${tracked.key}) ${de(enemy)} ?`,
        a: spell.cooldown.includes('/') ? `${cooldown}, selon le rang du sort.` : cooldown,
      })
    }
  }
  return cards
}

export function cardsFromLessons(lessons: readonly Lesson[]): Card[] {
  return lessons.flatMap((lesson) =>
    lesson.quiz.map((qa) => ({
      id: `l:${lesson.id}:${hash(qa.q)}`, q: qa.q, a: qa.a, context: lesson.title, kind: 'lesson' as const, lesson: lesson.id,
    })),
  )
}

// ───────────────────────────── Leitner ─────────────────────────────────────

const DAY = 86_400_000
/** Délai avant la prochaine révision, par boîte (1 à 5), en jours. */
export const BOX_INTERVAL_DAYS: Record<Box, number> = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 21 }
/** Une carte ratée revient après ce délai, pour ne pas la revoir dans la même minute. */
export const RETRY_DELAY_MS = 10 * 60 * 1000
export const SESSION_SIZE = 10

/** Nouvelle progression après une réponse : « Je savais » monte d'une boîte, « À revoir » retombe en boîte 1. */
export function grade(previous: CardProgress | undefined, known: boolean, now: number): CardProgress {
  const box = (known ? Math.min(5, (previous?.box ?? 1) + 1) : 1) as Box
  return {
    box,
    due: known ? now + BOX_INTERVAL_DAYS[box] * DAY : now + RETRY_DELAY_MS,
    seen: (previous?.seen ?? 0) + 1,
    known: (previous?.known ?? 0) + (known ? 1 : 0),
    updatedAt: now,
  }
}

export const isNew = (p: CardProgress | undefined): boolean => p === undefined
export const isDue = (p: CardProgress | undefined, now: number): boolean => p !== undefined && p.due <= now
/** Maîtrisée : boîte 4 ou 5. */
export const isMastered = (p: CardProgress | undefined): boolean => p !== undefined && p.box >= 4

function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * Choisit les cartes d'une session : d'abord celles à revoir (boîtes basses en premier),
 * puis des nouvelles, puis, s'il reste de la place, les moins bien connues.
 */
export function pickSession(
  cards: readonly Card[],
  progress: Readonly<Record<string, CardProgress>>,
  now: number,
  size: number = SESSION_SIZE,
  rng: () => number = Math.random,
): Card[] {
  const unique = [...new Map(cards.map((c) => [c.id, c])).values()]
  const due: Card[] = []
  const fresh: Card[] = []
  const later: Card[] = []
  for (const card of unique) {
    const p = progress[card.id]
    if (isNew(p)) fresh.push(card)
    else if (isDue(p, now)) due.push(card)
    else later.push(card)
  }
  const byUrgency = (a: Card, b: Card) => {
    const pa = progress[a.id]!
    const pb = progress[b.id]!
    return pa.box - pb.box || pa.due - pb.due || (a.id < b.id ? -1 : 1)
  }
  const picked = [...due.sort(byUrgency), ...shuffle(fresh, rng), ...later.sort(byUrgency)].slice(0, Math.max(0, size))
  return shuffle(picked, rng)
}

export interface DeckStats {
  total: number
  /** Jamais vues. */
  fresh: number
  /** À revoir maintenant. */
  due: number
  /** Boîtes 4 et 5. */
  mastered: number
  /** Nombre de cartes par boîte (index 0 = boîte 1). */
  boxes: [number, number, number, number, number]
}

export function deckStats(cards: readonly Card[], progress: Readonly<Record<string, CardProgress>>, now: number): DeckStats {
  const stats: DeckStats = { total: 0, fresh: 0, due: 0, mastered: 0, boxes: [0, 0, 0, 0, 0] }
  for (const id of new Set(cards.map((c) => c.id))) {
    const p = progress[id]
    stats.total++
    if (!p) {
      stats.fresh++
      continue
    }
    stats.boxes[p.box - 1]!++
    if (isDue(p, now)) stats.due++
    if (isMastered(p)) stats.mastered++
  }
  return stats
}

// ───────────────────────────── paquets ─────────────────────────────────────

export interface DeckContext {
  /** Clés de matchup en favori. */
  favorites: ReadonlySet<string>
  /** Clés de matchup où mon bilan est négatif. */
  weak: ReadonlySet<string>
}

/**
 * Cartes d'un paquet. Identifiants : "all", "champion:<Id>", "favorites", "weak",
 * "fundamentals", "matchup:<clé>", "lesson:<id>".
 */
export function deckCards(deck: string, cards: readonly Card[], context: DeckContext): Card[] {
  const [kind, ...rest] = deck.split(':')
  const arg = rest.join(':')
  switch (kind) {
    case 'all': return [...cards]
    case 'champion': return cards.filter((c) => c.champion === arg)
    case 'favorites': return cards.filter((c) => c.matchup !== undefined && context.favorites.has(c.matchup))
    case 'weak': return cards.filter((c) => c.matchup !== undefined && context.weak.has(c.matchup))
    case 'fundamentals': return cards.filter((c) => c.kind === 'lesson')
    case 'matchup': return cards.filter((c) => c.matchup === arg)
    case 'lesson': return cards.filter((c) => c.lesson === arg)
    default: return []
  }
}
