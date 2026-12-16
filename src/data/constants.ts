/**
 * Constantes partagées entre l'app et les scripts, SANS zod.
 *
 * L'app importe ce module directement : il ne doit dépendre de rien, pour que zod
 * reste hors du bundle client. `schema.ts` le réexporte pour les scripts.
 */

export type MyRoleId = 'mid' | 'adc'
export type DifficultyLevel = 1 | 2 | 3 | 4 | 5

/** Mes champions, dans l'ordre d'affichage. */
export const MY_CHAMPIONS: { id: string; role: MyRoleId }[] = [
  { id: 'Katarina', role: 'mid' },
  { id: 'Akali', role: 'mid' },
  { id: 'Zed', role: 'mid' },
  { id: 'Twitch', role: 'adc' },
  { id: 'Samira', role: 'adc' },
  { id: 'Jinx', role: 'adc' },
]

/** 1 = facile, 2 = favorable, 3 = équilibré (skill matchup), 4 = difficile, 5 = très dur. */
export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  1: 'Facile',
  2: 'Favorable',
  3: 'Équilibré',
  4: 'Difficile',
  5: 'Très dur',
}
