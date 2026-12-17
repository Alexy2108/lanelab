import { describe, expect, it } from 'vitest'
import type { Postgame } from '../data/schema.ts'
import { readReview } from './postgame.ts'

const answer = (label: string, flag = false) => ({ label, flag, lessons: [] })
const postgame: Postgame = {
  schema: 1,
  intro: 'Quelques questions.',
  questions: [
    { id: 'lane', question: 'Ta lane ?', answers: [answer('Gagnée'), answer('Perdue', true)] },
    { id: 'morts', question: 'Tes morts ?', answers: [answer('Peu'), answer('Beaucoup', true)] },
    { id: 'vision', question: 'Ta vision ?', answers: [answer('Bonne'), answer('Absente', true)] },
    { id: 'mental', question: 'Ton mental ?', answers: [answer('Calme'), answer('Tilt', true)] },
  ],
}

describe('readReview', () => {
  it('relève les réponses à travailler, dans l’ordre des questions', () => {
    const r = readReview(postgame, { vision: 1, lane: 1, morts: 0, mental: 0 })
    expect(r.archived).toBe(false)
    expect(r.points.map((p) => p.answer.label)).toEqual(['Perdue', 'Absente'])
  })

  it('ne trouve rien à signaler dans un bilan propre', () => {
    expect(readReview(postgame, { lane: 0, morts: 0, vision: 0, mental: 0 })).toEqual({ points: [], archived: false })
  })

  it('archive un bilan fait avec une ancienne checklist', () => {
    // Question renommée depuis : le bilan n'est pas « Rien à signaler », il est archivé.
    expect(readReview(postgame, { 'ancienne-question': 1 }).archived).toBe(true)
    // Réponse qui n'existe plus.
    expect(readReview(postgame, { lane: 4 }).archived).toBe(true)
    // Bilan vide (réponses illisibles au chargement).
    expect(readReview(postgame, {}).archived).toBe(true)
  })

  it('garde les points encore lisibles d’un bilan archivé', () => {
    const r = readReview(postgame, { lane: 1, supprimee: 0 })
    expect(r.archived).toBe(true)
    expect(r.points.map((p) => p.answer.label)).toEqual(['Perdue'])
  })
})
