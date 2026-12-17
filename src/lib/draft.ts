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
/**
 * Un trait favorable vaut autant qu'un trait défavorable : avant, un défavorable pesait plus, et les
 * ADC (quatre traits défavorables pour deux favorables) n'obtenaient presque jamais « Bon pick ».
 */
export const GOOD_TRAIT_POINTS = 6
export const BAD_TRAIT_POINTS = -6
/** Au-delà de deux ennemis partageant un trait, on ne compte plus. */
export const MAX_ENEMIES_PER_TRAIT = 2
/** Mon bilan : au plus ±8 points, à partir de 2 parties. */
export const RECORD_MAX_POINTS = 8
export const RECORD_MIN_GAMES = 2
/** Seuils du verdict. */
export const GOOD_PICK = 58
export const BAD_PICK = 42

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
  /** Une phrase complète, à afficher telle quelle. */
  text: string
  /** Trait de composition en cause (raisons `trait`), avec les ennemis qui le portent. */
  trait?: { name: string; description: string; enemies: string[] }
}

export interface DraftResult {
  champion: string
  /** Entre 0 et 100, 50 = neutre. */
  score: number
  verdict: 'good' | 'ok' | 'bad'
  reasons: DraftReason[]
  /** Déjà pris par l'équipe adverse : classé en dernier, plus jouable. */
  taken?: true
}

export const VERDICT_LABELS: Record<DraftResult['verdict'], string> = { good: 'Bon pick', ok: 'Jouable', bad: 'Risqué' }

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

function laneReasons(me: string, enemy: string, role: EnemyRole, weight: number, input: DraftInput): DraftReason[] {
  const name = input.nameOf(enemy)
  const against = role === 'support' ? `contre ${name} en support` : `contre ${name}`
  const reasons: DraftReason[] = []
  const sheet = input.sheets.find((s) => s.me === me && s.role === role && s.enemy === enemy)
  if (sheet) {
    const delta = Math.round((LANE_POINTS[sheet.difficulty] ?? 0) * weight)
    reasons.push({ kind: 'lane', delta, text: `Matchup ${DIFFICULTY_LABELS[sheet.difficulty].toLowerCase()} ${against}, d’après la fiche.` })
  } else {
    reasons.push({ kind: 'info', delta: 0, text: `Pas encore de fiche ${against}.` })
  }
  const record = input.records.get(matchupKey(me, role, enemy))
  if (record && played(record) >= RECORD_MIN_GAMES) {
    const rate = record.wins / played(record)
    const delta = Math.round((rate - 0.5) * 2 * RECORD_MAX_POINTS * weight)
    reasons.push({ kind: 'record', delta, text: `Ton bilan contre ${name} : ${formatRecord(record)}.` })
  }
  return reasons
}

/** « Ahri », « Ahri et Lux », « Ahri, Lux et Zed ». */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`
}

/** Fragment écrit en minuscule, sans point (`draft.json`) → phrase : majuscule et point final. */
export function sentence(fragment: string): string {
  const s = fragment.trim()
  if (!s) return s
  return `${s[0]!.toLocaleUpperCase('fr')}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}`
}

function traitReasons(me: string, input: DraftInput): DraftReason[] {
  const { draft } = input
  const mine = draft?.mine[me]
  if (!draft || !mine) return []
  const traits = new Map(draft.traits.map((t) => [t.id, t]))
  const reasons: DraftReason[] = []
  const add = (entries: { trait: string; why: string }[], points: number) => {
    // Un ennemi ne compte qu'une fois de chaque côté : Leona (contrôle ciblé, engage, tank) n'est pas
    // trois raisons de ne pas prendre Twitch. Les traits sont lus dans l'ordre où le guide les donne.
    const seen = new Set<string>()
    for (const entry of entries) {
      const holders = input.enemies.filter((e) => !seen.has(e) && draft.champions[e]?.includes(entry.trait))
      if (holders.length === 0) continue
      for (const h of holders) seen.add(h)
      const counted = Math.min(holders.length, MAX_ENEMIES_PER_TRAIT)
      const trait = traits.get(entry.trait)
      reasons.push({
        kind: 'trait',
        delta: points * counted,
        text: sentence(entry.why),
        trait: { name: trait?.name ?? entry.trait, description: trait?.description ?? '', enemies: holders.map(input.nameOf) },
      })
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
      // Déjà pris en face : plus jouable, les autres raisons ne comptent plus.
      if (input.enemies.includes(champion)) {
        const reasons: DraftReason[] = [{ kind: 'info', delta: 0, text: 'Déjà pris par l’équipe adverse.' }]
        return { champion, score: BASE_SCORE, verdict: 'ok' as const, reasons, order, taken: true }
      }
      const reasons: DraftReason[] = []
      if (input.laneOpponent && input.laneOpponent !== champion) reasons.push(...laneReasons(champion, input.laneOpponent, laneRole, 1, input))
      if (input.role === 'adc' && input.enemySupport && input.enemySupport !== champion)
        reasons.push(...laneReasons(champion, input.enemySupport, 'support', SUPPORT_WEIGHT, input))
      reasons.push(...traitReasons(champion, input))
      const score = clamp(BASE_SCORE + reasons.reduce((sum, r) => sum + r.delta, 0), 0, 100)
      // Les raisons qui pèsent le plus d'abord, les simples informations à la fin.
      reasons.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      const verdict: DraftResult['verdict'] = score >= GOOD_PICK ? 'good' : score <= BAD_PICK ? 'bad' : 'ok'
      return { champion, score, verdict, reasons, order, taken: false }
    })
    .sort((a, b) => Number(a.taken) - Number(b.taken) || b.score - a.score || a.order - b.order)
    .map(({ champion, score, verdict, reasons, taken }) => ({ champion, score, verdict, reasons, ...(taken && { taken: true as const }) }))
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
