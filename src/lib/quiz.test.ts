import { describe, expect, it } from 'vitest'
import type { ChampionBundle } from '../data/app-types.ts'
import { makeGuide, makeKit, makeLesson, makeMatchup } from '../test/fixtures.ts'
import {
  BOX_INTERVAL_DAYS, cardsFromBundle, cardsFromLessons, deckCards, deckStats, grade, hash, isDue, pickSession, RETRY_DELAY_MS,
} from './quiz.ts'
import type { Card } from './quiz.ts'
import type { CardProgress } from './state.ts'

const DAY = 86_400_000
const NOW = 1_700_000_000_000

/** Générateur pseudo-aléatoire déterministe pour les tests. */
function seeded(seed = 1): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const bundle = (): ChampionBundle => {
  const kit = makeKit('Ahri')
  return {
    schema: 1,
    id: 'Katarina',
    role: 'mid',
    guide: makeGuide(),
    otp: null,
    sheets: [makeMatchup(), makeMatchup({ enemy: 'Zed', track: [{ key: 'R', why: 'Son ultime décide du trade.' }] })],
    stats: null,
    kits: { Ahri: { id: 'Ahri', passive: kit.passive, spells: kit.spells.map(({ key, name, cooldown, description }) => ({ key, name, cooldown, description })) } },
    refs: [],
  }
}
const names = (id: string) => (id === 'MonkeyKing' ? 'Wukong' : id)

describe('cartes', () => {
  const cards = cardsFromBundle(bundle(), names)
  it('reprend le quiz du guide et des fiches', () => {
    expect(cards.filter((c) => c.kind === 'guide')).toHaveLength(3)
    expect(cards.filter((c) => c.kind === 'sheet')).toHaveLength(4)
    expect(cards.find((c) => c.kind === 'sheet')).toMatchObject({ context: 'Katarina contre Ahri', champion: 'Katarina', matchup: 'Katarina/mid/Ahri' })
  })
  it('génère des cartes depuis le danger, la fenêtre et les cooldowns du kit', () => {
    const danger = cards.find((c) => c.id === 'x:danger:Katarina/mid/Ahri')!
    expect(danger.q).toBe('Avec Katarina, que dois-tu respecter absolument contre Ahri ?')
    expect(danger.a).toBe(makeMatchup().danger)
    expect(cards.find((c) => c.id === 'x:window:Katarina/mid/Ahri')!.a).toBe(makeMatchup().window)
    const cd = cards.find((c) => c.id === 'x:cd:Katarina/mid/Ahri:E')!
    expect(cd.q).toBe("Quel est le cooldown de Charme (E) d'Ahri ?")
    expect(cd.a).toBe('12 s')
    expect(cards.find((c) => c.id === 'x:cd:Katarina/mid/Ahri:R')!.a).toBe('140 / 120 / 100 s, selon le rang du sort.')
  })
  it("n'invente pas de cooldown quand le kit manque", () => {
    expect(cards.some((c) => c.id.startsWith('x:cd:Katarina/mid/Zed'))).toBe(false)
    expect(cards.some((c) => c.id === 'x:danger:Katarina/mid/Zed')).toBe(true)
  })
  it('donne des ids uniques et stables', () => {
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length)
    expect(cardsFromBundle(bundle(), names).map((c) => c.id)).toEqual(cards.map((c) => c.id))
    expect(hash('abc')).toBe(hash('abc'))
    expect(hash('abc')).not.toBe(hash('abd'))
  })
  it('supporte un lot vide', () => {
    expect(cardsFromBundle({ schema: 1, id: 'Zed', role: 'mid', guide: null, otp: null, sheets: [], stats: null, kits: {}, refs: [] }, names)).toEqual([])
  })
  it('reprend le quiz des leçons', () => {
    const cards = cardsFromLessons([makeLesson(), makeLesson({ id: 'tempo', title: 'Le tempo', quiz: [] })])
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ kind: 'lesson', lesson: 'gestion-de-vague', context: 'Gérer ta vague' })
  })
})

describe('boîtes de Leitner', () => {
  it('monte d’une boîte quand tu savais, avec un délai croissant', () => {
    let p = grade(undefined, true, NOW)
    expect(p).toEqual({ box: 2, due: NOW + 1 * DAY, seen: 1, known: 1, updatedAt: NOW })
    p = grade(p, true, NOW)
    expect(p.box).toBe(3)
    expect(p.due).toBe(NOW + 3 * DAY)
    p = grade(grade(p, true, NOW), true, NOW)
    expect(p.box).toBe(5)
    expect(p.due).toBe(NOW + BOX_INTERVAL_DAYS[5] * DAY)
    expect(grade(p, true, NOW).box).toBe(5)
    expect(p.seen).toBe(4)
  })
  it('retombe en boîte 1 quand c’est à revoir', () => {
    const p = grade({ box: 4, due: 0, seen: 5, known: 5, updatedAt: 0 }, false, NOW)
    expect(p).toEqual({ box: 1, due: NOW + RETRY_DELAY_MS, seen: 6, known: 5, updatedAt: NOW })
    expect(isDue(p, NOW)).toBe(false)
    expect(isDue(p, NOW + RETRY_DELAY_MS)).toBe(true)
    expect(isDue(undefined, NOW)).toBe(false)
  })
})

describe('pickSession', () => {
  const cards: Card[] = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, q: `q${i}`, a: `a${i}`, context: '', kind: 'sheet' as const }))
  const p = (box: CardProgress['box'], due: number): CardProgress => ({ box, due, seen: 1, known: 0, updatedAt: 0 })

  it('prend au plus la taille demandée, sans doublon', () => {
    const session = pickSession([...cards, ...cards], {}, NOW, 10, seeded())
    expect(session).toHaveLength(10)
    expect(new Set(session.map((c) => c.id)).size).toBe(10)
    expect(pickSession(cards.slice(0, 4), {}, NOW, 10, seeded())).toHaveLength(4)
    expect(pickSession([], {}, NOW)).toEqual([])
  })
  it('sert d’abord les cartes à revoir, boîtes basses en premier', () => {
    const progress: Record<string, CardProgress> = {
      c0: p(3, NOW - 1), c1: p(1, NOW - 1), c2: p(2, NOW - 1), c3: p(5, NOW + DAY), c4: p(1, NOW + 60_000),
    }
    const session = pickSession(cards, progress, NOW, 3, seeded())
    expect(session.map((c) => c.id).sort()).toEqual(['c0', 'c1', 'c2'])
    const two = pickSession(cards, progress, NOW, 2, seeded())
    expect(two.map((c) => c.id).sort()).toEqual(['c1', 'c2'])
  })
  it('complète avec des nouvelles cartes avant celles qui ne sont pas encore dues', () => {
    const few = cards.slice(0, 5)
    const progress: Record<string, CardProgress> = { c0: p(2, NOW - 1), c1: p(4, NOW + DAY), c2: p(2, NOW + DAY) }
    expect(pickSession(few, progress, NOW, 3, seeded()).map((c) => c.id).sort()).toEqual(['c0', 'c3', 'c4'])
    expect(pickSession(few, progress, NOW, 4, seeded()).map((c) => c.id).sort()).toEqual(['c0', 'c2', 'c3', 'c4'])
    expect(pickSession(few, progress, NOW, 10, seeded())).toHaveLength(5)
  })
  it('est déterministe à générateur égal', () => {
    expect(pickSession(cards, {}, NOW, 10, seeded(7)).map((c) => c.id)).toEqual(pickSession(cards, {}, NOW, 10, seeded(7)).map((c) => c.id))
  })
})

describe('deckStats', () => {
  it('compte nouvelles, dues, maîtrisées et par boîte', () => {
    const cards: Card[] = ['a', 'b', 'c', 'd', 'a'].map((id) => ({ id, q: '', a: '', context: '', kind: 'sheet' as const }))
    const stats = deckStats(cards, {
      a: { box: 1, due: NOW - 1, seen: 1, known: 0, updatedAt: 0 },
      b: { box: 4, due: NOW + DAY, seen: 3, known: 3, updatedAt: 0 },
      c: { box: 5, due: NOW - 1, seen: 5, known: 5, updatedAt: 0 },
      ailleurs: { box: 2, due: 0, seen: 1, known: 1, updatedAt: 0 },
    }, NOW)
    expect(stats).toEqual({ total: 4, fresh: 1, due: 2, mastered: 2, boxes: [1, 0, 0, 1, 1] })
  })
})

describe('deckCards', () => {
  const cards = [...cardsFromBundle(bundle(), names), ...cardsFromLessons([makeLesson()])]
  const none = { favorites: new Set<string>(), weak: new Set<string>() }
  it('filtre par champion, matchup, leçon et fondamentaux', () => {
    expect(deckCards('all', cards, none)).toHaveLength(cards.length)
    expect(deckCards('champion:Katarina', cards, none)).toHaveLength(cards.length - 1)
    expect(deckCards('champion:Zed', cards, none)).toEqual([])
    expect(deckCards('matchup:Katarina/mid/Zed', cards, none).every((c) => c.matchup === 'Katarina/mid/Zed')).toBe(true)
    expect(deckCards('matchup:Katarina/mid/Zed', cards, none)).toHaveLength(4)
    expect(deckCards('fundamentals', cards, none).map((c) => c.kind)).toEqual(['lesson'])
    expect(deckCards('lesson:gestion-de-vague', cards, none)).toHaveLength(1)
    expect(deckCards('inconnu', cards, none)).toEqual([])
  })
  it('suit les favoris et les matchups au bilan négatif', () => {
    const ctx = { favorites: new Set(['Katarina/mid/Ahri']), weak: new Set(['Katarina/mid/Zed']) }
    expect(deckCards('favorites', cards, ctx).every((c) => c.matchup === 'Katarina/mid/Ahri')).toBe(true)
    expect(deckCards('favorites', cards, ctx).length).toBeGreaterThan(0)
    expect(deckCards('weak', cards, ctx).every((c) => c.matchup === 'Katarina/mid/Zed')).toBe(true)
    expect(deckCards('favorites', cards, none)).toEqual([])
  })
})
