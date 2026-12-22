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

/** Objets que le jeu interdit de porter ensemble (groupes du wiki officiel, parmi ceux que l'app cite). */
export const EXCLUSIVE_ITEMS: readonly (readonly string[])[] = [
  // Pénétration d'armure
  ['Salutations de Dominik', 'Rappel mortel', 'Rancune de Serylda', 'Couperet noir', 'Terminus'],
  // Pénétration magique
  ['Bâton du vide', 'Fleur de crypte', 'Malédiction du sanguinaire', 'Terminus'],
  // Bouclier à bas PV
  ['Arc-bouclier immortel', 'Gueule de Malmortius', 'Gage de Sterak', 'Harnais protoplasmique', "Bâton de l'archange"],
  // Bouclier qui bloque un sort
  ['Voile de la banshee', 'Manteau de la nuit'],
  // Auto renforcée après un sort
  ['Fléau de liche', 'Force de la trinité', 'Gantelet givrant', 'Aube et crépuscule'],
  ['Hydre vorace', 'Hydre titanesque', 'Hydre profane'],
  ['Sceau noir', "Voleur d'âmes de Mejai"],
]
