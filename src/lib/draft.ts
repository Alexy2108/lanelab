/**
 * Aide à la draft : classe mes champions d'un rôle face aux picks adverses déjà visibles.
 *
 * Trois signaux, chacun optionnel : la difficulté de la lane (fiches), les traits de
 * composition (`data/learn/draft.json`) et mon propre bilan. Le score reste lisible :
 * chaque point gagné ou perdu a une raison affichée.
 */
import type { GuideRef, SheetRef } from '../data/app-types.ts'
import { DIFFICULTY_LABELS } from '../data/constants.ts'
import type { Draft, EnemyRole, MyRole } from '../data/schema.ts'
import { formatRecord } from './format.ts'
import { matchupKey, played } from './state.ts'
import type { WinLoss } from './state.ts'

// Barème. Volontairement simple : c'est une aide, pas un oracle.
export const BASE_SCORE = 50
/** Points selon la difficulté (1 à 5) de la lane contre l'adversaire direct. */
export const LANE_POINTS: Record<number, number> = { 1: 20, 2: 10, 3: 0, 4: -10, 5: -20 }
/** Le support adverse pèse moins que l'ADC adverse. */
export const SUPPORT_WEIGHT = 0.6
export const GOOD_TRAIT_POINTS = 5
export const BAD_TRAIT_POINTS = -6
/** Au-delà de deux ennemis partageant un trait, on ne compte plus. */
export const MAX_ENEMIES_PER_TRAIT = 2
/** Mon bilan : au plus ±8 points, à partir de 2 parties. */
export const RECORD_MAX_POINTS = 8
export const RECORD_MIN_GAMES = 2

export interface DraftInput {
  role: MyRole
  /** Mes champions pour ce rôle, dans l'ordre d'affichage. */
  candidates: readonly string[]
  /** Champions adverses déjà visibles (0 à 5). */
  enemies: readonly string[]
  /** Adversaire direct : mid adverse, ou ADC adverse en botlane. */
  laneOpponent?: string | undefined
  /** Support adverse (botlane seulement). */
  enemySupport?: string | undefined
  sheets: readonly SheetRef[]
  draft: Draft | null
  /** Mon bilan par clé de matchup. */
  records: ReadonlyMap<string, WinLoss>
  nameOf: (id: string) => string
}

export interface DraftReason {
  kind: 'lane' | 'trait' | 'record' | 'info'
  /** Points ajoutés (positif) ou retirés (négatif). 0 pour une simple information. */
  delta: number
  text: string
}

export interface DraftResult {
  champion: string
  /** Entre 0 et 100, 50 = neutre. */
  score: number
  verdict: 'good' | 'ok' | 'bad'
  reasons: DraftReason[]
}

export const VERDICT_LABELS: Record<DraftResult['verdict'], string> = { good: 'Bon pick', ok: 'Jouable', bad: 'Risqué' }

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

function laneReasons(me: string, enemy: string, role: EnemyRole, weight: number, input: DraftInput): DraftReason[] {
  const name = input.nameOf(enemy)
  const where = role === 'support' ? `${name} en support` : `${name} en lane`
  const reasons: DraftReason[] = []
  const sheet = input.sheets.find((s) => s.me === me && s.role === role && s.enemy === enemy)
  if (sheet) {
    const delta = Math.round((LANE_POINTS[sheet.difficulty] ?? 0) * weight)
    reasons.push({ kind: 'lane', delta, text: `Contre ${where} : ${DIFFICULTY_LABELS[sheet.difficulty].toLowerCase()}` })
  } else {
    reasons.push({ kind: 'info', delta: 0, text: `Pas encore de fiche contre ${where}` })
  }
  const record = input.records.get(matchupKey(me, role, enemy))
  if (record && played(record) >= RECORD_MIN_GAMES) {
    const rate = record.wins / played(record)
    const delta = Math.round((rate - 0.5) * 2 * RECORD_MAX_POINTS * weight)
    reasons.push({ kind: 'record', delta, text: `Ton bilan contre ${name} : ${formatRecord(record)}` })
  }
  return reasons
}

function traitReasons(me: string, input: DraftInput): DraftReason[] {
  const { draft } = input
  const mine = draft?.mine[me]
  if (!draft || !mine) return []
  const traitName = new Map(draft.traits.map((t) => [t.id, t.name]))
  const reasons: DraftReason[] = []
  const add = (entries: { trait: string; why: string }[], points: number) => {
    for (const entry of entries) {
      const holders = input.enemies.filter((e) => draft.champions[e]?.includes(entry.trait))
      if (holders.length === 0) continue
      const counted = Math.min(holders.length, MAX_ENEMIES_PER_TRAIT)
      const names = holders.map(input.nameOf).join(', ')
      reasons.push({ kind: 'trait', delta: points * counted, text: `${traitName.get(entry.trait) ?? entry.trait} (${names}) : ${entry.why}` })
    }
  }
  add(mine.goodInto, GOOD_TRAIT_POINTS)
  add(mine.badInto, BAD_TRAIT_POINTS)
  return reasons
}

/** Classe les champions candidats, du meilleur score au moins bon. */
export function scoreDraft(input: DraftInput): DraftResult[] {
  const laneRole: EnemyRole = input.role === 'mid' ? 'mid' : 'adc'
  return input.candidates
    .map((champion, order) => {
      const reasons: DraftReason[] = []
      if (input.laneOpponent && input.laneOpponent !== champion) reasons.push(...laneReasons(champion, input.laneOpponent, laneRole, 1, input))
      if (input.role === 'adc' && input.enemySupport && input.enemySupport !== champion)
        reasons.push(...laneReasons(champion, input.enemySupport, 'support', SUPPORT_WEIGHT, input))
      reasons.push(...traitReasons(champion, input))
      if (input.enemies.includes(champion)) reasons.push({ kind: 'info', delta: 0, text: 'Déjà pris par l’équipe adverse' })
      const score = clamp(BASE_SCORE + reasons.reduce((sum, r) => sum + r.delta, 0), 0, 100)
      // Les raisons qui pèsent le plus d'abord, les simples informations à la fin.
      reasons.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      const verdict: DraftResult['verdict'] = score >= 60 ? 'good' : score <= 40 ? 'bad' : 'ok'
      return { champion, score, verdict, reasons, order, taken: input.enemies.includes(champion) }
    })
    .sort((a, b) => Number(a.taken) - Number(b.taken) || b.score - a.score || a.order - b.order)
    .map(({ champion, score, verdict, reasons }) => ({ champion, score, verdict, reasons }))
}

export interface BanSuggestion {
  champion: string
  /** Pour quels champions ce ban est conseillé, et pourquoi. */
  reasons: { from: string; why: string }[]
}

/** Bans conseillés par les guides de mes champions du rôle, les plus cités d'abord. */
export function banSuggestions(guides: readonly GuideRef[], role: MyRole, exclude: readonly string[] = []): BanSuggestion[] {
  const map = new Map<string, BanSuggestion>()
  for (const guide of guides) {
    if (guide.role !== role) continue
    for (const ban of guide.bans) {
      if (exclude.includes(ban.champion)) continue
      const entry = map.get(ban.champion) ?? { champion: ban.champion, reasons: [] }
      entry.reasons.push({ from: guide.id, why: ban.why })
      map.set(ban.champion, entry)
    }
  }
  return [...map.values()].sort((a, b) => b.reasons.length - a.reasons.length)
}
