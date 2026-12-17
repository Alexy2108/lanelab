/** Checklist d'après-game : lecture des réponses d'un bilan. */
import type { Postgame } from '../data/schema.ts'

type Question = Postgame['questions'][number]
type Answer = Question['answers'][number]

export interface ReviewReading {
  /** Réponses qui révèlent un point à travailler, dans l'ordre des questions. */
  points: { question: string; answer: Answer }[]
  /**
   * Vrai si le bilan a été fait avec une autre version de la checklist : une question a disparu ou
   * changé de réponses. Ses points ne sont alors plus fiables, on ne dit pas « Rien à signaler ».
   */
  archived: boolean
}

/** Lit les réponses d'un bilan (id de question → index de la réponse) avec la checklist actuelle. */
export function readReview(postgame: Postgame, answers: Readonly<Record<string, number>>): ReviewReading {
  const byId = new Map(postgame.questions.map((q) => [q.id, q]))
  const entries = Object.entries(answers)
  const archived = entries.length === 0 || entries.some(([id, index]) => byId.get(id)?.answers[index] === undefined)
  const points = postgame.questions.flatMap((q) => {
    const index = answers[q.id]
    const answer = index === undefined ? undefined : q.answers[index]
    return answer?.flag ? [{ question: q.question, answer }] : []
  })
  return { points, archived }
}
