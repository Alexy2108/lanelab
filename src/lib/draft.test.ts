import { describe, expect, it } from 'vitest'
import type { GuideRef, SheetRef } from '../data/app-types.ts'
import type { Draft } from '../data/schema.ts'
import { banSuggestions, joinNames, scoreDraft, sentence } from './draft.ts'
import type { DraftInput } from './draft.ts'

const sheet = (me: string, enemy: string, difficulty: SheetRef['difficulty'], role: SheetRef['role'] = 'mid'): SheetRef => ({
  me, enemy, role, difficulty, verdict: 'verdict', patch: '26.24',
})

const draft: Draft = {
  schema: 1,
  principles: ['a'.repeat(10), 'b'.repeat(10), 'c'.repeat(10)],
  traits: [
    { id: 'cc-cible', name: 'Contrôles ciblés', description: 'Étourdissements et suppressions à la demande.' },
    { id: 'fragile', name: 'Cibles fragiles', description: 'Carries sans mobilité ni résistances.' },
    { id: 'tank', name: 'Tanks', description: 'Frontline difficile à tuer.' },
    { id: 'poke', name: 'Poke', description: 'Harcèlement à longue portée.' },
  ],
  mine: {
    Katarina: {
      goodInto: [{ trait: 'fragile', why: 'tu les tues en un combo' }],
      badInto: [{ trait: 'cc-cible', why: 'ton ultime est annulé' }],
    },
    Zed: { goodInto: [{ trait: 'fragile', why: 'ton ultime les exécute' }], badInto: [{ trait: 'tank', why: 'tu ne les tues pas' }] },
  },
  champions: {
    Lissandra: ['cc-cible'], Malzahar: ['cc-cible'], Leona: ['cc-cible', 'tank'], Jinx: ['fragile'], Lux: ['fragile', 'poke'], Ornn: ['tank'],
  },
  damage: { magic: ['Lissandra', 'Malzahar', 'Leona', 'Lux'], mixed: ['Ornn'] },
}

const input = (over: Partial<DraftInput> = {}): DraftInput => ({
  role: 'mid',
  candidates: ['Katarina', 'Akali', 'Zed'],
  enemies: [],
  sheets: [],
  draft: null,
  records: new Map(),
  nameOf: (id) => id,
  ...over,
})
const byChampion = (results: ReturnType<typeof scoreDraft>) => Object.fromEntries(results.map((r) => [r.champion, r]))

describe('scoreDraft', () => {
  it('reste neutre et dans l’ordre d’affichage sans aucune donnée', () => {
    const results = scoreDraft(input())
    expect(results.map((r) => r.champion)).toEqual(['Katarina', 'Akali', 'Zed'])
    expect(results.every((r) => r.score === 50 && r.verdict === 'ok' && r.reasons.length === 0)).toBe(true)
  })

  it('tient compte de la difficulté de la lane', () => {
    const results = scoreDraft(input({
      enemies: ['Ahri'], laneOpponent: 'Ahri',
      sheets: [sheet('Katarina', 'Ahri', 4), sheet('Akali', 'Ahri', 2), sheet('Zed', 'Ahri', 1)],
    }))
    expect(results.map((r) => [r.champion, r.score])).toEqual([['Zed', 70], ['Akali', 60], ['Katarina', 40]])
    expect(results.map((r) => r.verdict)).toEqual(['good', 'good', 'bad'])
    expect(results[0]!.reasons[0]).toEqual({ kind: 'lane', delta: 20, text: 'Matchup facile contre Ahri, d’après la fiche.' })
  })

  it('signale une fiche manquante sans changer le score', () => {
    const r = byChampion(scoreDraft(input({ enemies: ['Ahri'], laneOpponent: 'Ahri', sheets: [sheet('Zed', 'Ahri', 2)] })))
    expect(r.Katarina!.score).toBe(50)
    expect(r.Katarina!.reasons).toEqual([{ kind: 'info', delta: 0, text: 'Pas encore de fiche contre Ahri.' }])
  })

  it('applique les traits de composition, plafonnés à deux ennemis par trait', () => {
    const r = byChampion(scoreDraft(input({ enemies: ['Lissandra', 'Malzahar', 'Leona', 'Jinx'], draft })))
    // Katarina : +6 (Jinx fragile) − 12 (trois contrôles ciblés, plafonnés à deux)
    expect(r.Katarina!.score).toBe(44)
    expect(r.Katarina!.reasons[0]).toEqual({
      kind: 'trait', delta: -12, text: 'Ton ultime est annulé.',
      trait: { name: 'Contrôles ciblés', description: 'Étourdissements et suppressions à la demande.', enemies: ['Lissandra', 'Malzahar', 'Leona'] },
    })
    // Zed : +6 (Jinx) − 6 (Leona tank)
    expect(r.Zed!.score).toBe(50)
    // Akali n'a pas d'entrée dans draft.json : neutre
    expect(r.Akali!.score).toBe(50)
  })

  it('compte un ennemi une seule fois de chaque côté', () => {
    const both: Draft = {
      ...draft,
      mine: { Zed: { goodInto: [{ trait: 'fragile', why: 'a' }, { trait: 'poke', why: 'b' }], badInto: [{ trait: 'cc-cible', why: 'c' }, { trait: 'tank', why: 'd' }] } },
    }
    const r = byChampion(scoreDraft(input({ enemies: ['Leona', 'Lux'], draft: both })))
    // Lux est fragile et poke : +6 une fois. Leona, contrôle ciblé et tank : −6 une fois.
    expect(r.Zed!.reasons.map((x) => [x.trait?.name, x.delta])).toEqual([['Cibles fragiles', 6], ['Contrôles ciblés', -6]])
    expect(r.Zed!.score).toBe(50)
  })

  it('dit « Bon pick » aussi pour un ADC quand la composition lui sourit', () => {
    const adc: Draft = {
      ...draft,
      mine: { Twitch: { goodInto: [{ trait: 'fragile', why: 'a' }, { trait: 'tank', why: 'b' }], badInto: [{ trait: 'cc-cible', why: 'c' }] } },
    }
    const r = byChampion(scoreDraft(input({ role: 'adc', candidates: ['Twitch'], enemies: ['Jinx', 'Lux', 'Ornn', 'Malzahar'], draft: adc })))
    // +12 (deux fragiles) + 6 (Ornn) − 6 (Malzahar)
    expect(r.Twitch!.score).toBe(62)
    expect(r.Twitch!.verdict).toBe('good')
  })

  it('ajoute mon bilan à partir de deux parties', () => {
    const records = new Map([
      ['Katarina/mid/Ahri', { wins: 4, losses: 0 }],
      ['Akali/mid/Ahri', { wins: 0, losses: 3 }],
      ['Zed/mid/Ahri', { wins: 1, losses: 0 }],
    ])
    const r = byChampion(scoreDraft(input({ enemies: ['Ahri'], laneOpponent: 'Ahri', records, sheets: [sheet('Katarina', 'Ahri', 3)] })))
    expect(r.Katarina!.score).toBe(58)
    expect(r.Katarina!.reasons.find((x) => x.kind === 'record')).toEqual({ kind: 'record', delta: 8, text: 'Ton bilan contre Ahri : 4V 0D.' })
    expect(r.Akali!.score).toBe(42)
    expect(r.Zed!.reasons.some((x) => x.kind === 'record')).toBe(false)
  })

  it('pèse l’ADC adverse plus que le support en botlane', () => {
    const results = scoreDraft(input({
      role: 'adc', candidates: ['Twitch', 'Jinx'], enemies: ['Caitlyn', 'Leona'], laneOpponent: 'Caitlyn', enemySupport: 'Leona',
      sheets: [sheet('Twitch', 'Caitlyn', 4, 'adc'), sheet('Twitch', 'Leona', 5, 'support'), sheet('Jinx', 'Caitlyn', 3, 'adc'), sheet('Jinx', 'Leona', 4, 'support')],
    }))
    const r = byChampion(results)
    expect(r.Twitch!.score).toBe(50 - 10 - 12)
    expect(r.Jinx!.score).toBe(50 - 6)
    expect(results[0]!.champion).toBe('Jinx')
    expect(r.Twitch!.reasons.map((x) => x.text)).toContain('Matchup très dur contre Leona en support, d’après la fiche.')
  })

  it('ignore le support adverse pour un champion mid', () => {
    const r = byChampion(scoreDraft(input({ enemies: ['Leona'], enemySupport: 'Leona', sheets: [sheet('Katarina', 'Leona', 5, 'support')] })))
    expect(r.Katarina!.score).toBe(50)
  })

  it('place en dernier un champion déjà pris en face, sans autre raison', () => {
    const results = scoreDraft(input({ enemies: ['Ahri', 'Katarina'], laneOpponent: 'Ahri', sheets: [sheet('Katarina', 'Ahri', 1)] }))
    expect(results.map((r) => r.champion)).toEqual(['Akali', 'Zed', 'Katarina'])
    expect(results[2]!.reasons.map((x) => x.text)).toEqual(['Déjà pris par l’équipe adverse.'])
    expect(results.map((r) => r.taken)).toEqual([undefined, undefined, true])
  })

  it('borne le score entre 0 et 100', () => {
    const many: Draft = { ...draft, mine: { Katarina: { goodInto: [], badInto: draft.traits.map((t) => ({ trait: t.id, why: 'aïe aïe aïe' })) } } }
    const r = byChampion(scoreDraft(input({
      enemies: ['Leona', 'Lux', 'Ornn', 'Lissandra', 'Jinx'], laneOpponent: 'Lux', draft: many,
      sheets: [sheet('Katarina', 'Lux', 5)], records: new Map([['Katarina/mid/Lux', { wins: 0, losses: 9 }]]),
    })))
    expect(r.Katarina!.score).toBe(0)
  })
})

describe('phrases', () => {
  it('relie les noms à la française', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Ahri'])).toBe('Ahri')
    expect(joinNames(['Ahri', 'Lux'])).toBe('Ahri et Lux')
    expect(joinNames(['Ahri', 'Lux', 'Zed'])).toBe('Ahri, Lux et Zed')
  })
  it('fait une phrase d’un fragment', () => {
    expect(sentence('tu les tues en un combo')).toBe('Tu les tues en un combo.')
    expect(sentence('Déjà une phrase.')).toBe('Déjà une phrase.')
    expect(sentence('élan !')).toBe('Élan !')
  })
})

describe('banSuggestions', () => {
  const guide = (id: string, role: GuideRef['role'], bans: string[]): GuideRef => ({
    id, role, patch: '26.24', tagline: 't', bans: bans.map((champion) => ({ champion, why: `gênant pour ${id}` })),
  })
  it('regroupe les bans des guides du rôle, les plus cités d’abord', () => {
    const guides = [guide('Katarina', 'mid', ['Galio', 'Vex']), guide('Zed', 'mid', ['Malphite', 'Vex']), guide('Twitch', 'adc', ['Leona'])]
    const bans = banSuggestions(guides, 'mid')
    expect(bans.map((b) => b.champion)).toEqual(['Vex', 'Galio', 'Malphite'])
    expect(bans[0]!.reasons).toEqual([{ from: 'Katarina', why: 'gênant pour Katarina' }, { from: 'Zed', why: 'gênant pour Zed' }])
    expect(banSuggestions(guides, 'adc').map((b) => b.champion)).toEqual(['Leona'])
    expect(banSuggestions(guides, 'mid', ['Vex']).map((b) => b.champion)).toEqual(['Galio', 'Malphite'])
    expect(banSuggestions([], 'mid')).toEqual([])
  })
})
