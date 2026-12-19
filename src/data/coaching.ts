/**
 * Contenu curé des outils personnels : erreurs du débrief express, objectifs de partie,
 * phrases de reset après une mort. Court, concret, à la deuxième personne.
 *
 * Les ids sont enregistrés dans les parties du joueur : ne jamais en changer un. Pour retirer une
 * erreur, la laisser ici avec `retired: true` (elle reste lisible dans l'historique).
 */
import type { MyRole } from './schema.ts'

export interface DebriefTag {
  id: string
  /** Libellé du bouton : court, une seule idée. */
  label: string
  /** Rôles où l'erreur est proposée. */
  roles: readonly MyRole[]
  /** Point positif : compté à part, jamais dans les erreurs récurrentes. */
  positive?: true
  /** Objectif proposé quand cette erreur revient (id de `GOALS`). */
  goal?: string
  retired?: true
}

const BOTH: readonly MyRole[] = ['mid', 'adc']

/** 14 erreurs (13 en mid, 12 en ADC) et un point positif. */
export const DEBRIEF_TAGS: readonly DebriefTag[] = [
  { id: 'flash-dispo', label: 'Mort avec Saut éclair dispo', roles: BOTH, goal: 'flash-tot' },
  { id: 'reste-apres-kill', label: 'Rester après le kill', roles: BOTH, goal: 'apres-kill' },
  { id: 'avant-controle', label: 'Engager avant son contrôle', roles: ['mid'], goal: 'attendre-controle' },
  { id: 'engage-support', label: "Se faire prendre par l'engage du support", roles: ['adc'], goal: 'portee-engage' },
  { id: 'gank-sans-ward', label: 'Mort sur un gank sans ward', roles: BOTH, goal: 'balise' },
  { id: 'trade-vague', label: 'Trade dans sa vague', roles: BOTH, goal: 'trade-hors-vague' },
  { id: 'niveaux', label: 'Niveaux 2, 3 ou 6 pris en retard', roles: BOTH, goal: 'niveaux' },
  { id: 'roam-rate', label: 'Vague perdue pour un roam raté', roles: ['mid'], goal: 'roam-vague' },
  { id: 'recall', label: 'Recall au mauvais moment', roles: BOTH, goal: 'recall' },
  { id: 'farm-tour', label: 'Farm raté sous tour', roles: BOTH, goal: 'farm-tour' },
  { id: 'ulti-vide', label: 'Ultime lancé dans le vide', roles: BOTH, goal: 'ulti' },
  { id: 'tf-premier', label: 'Teamfight : entrer en premier', roles: BOTH, goal: 'tf-attendre' },
  { id: 'side-seul', label: 'Mort sans allié en lane de côté', roles: BOTH, goal: 'side-vision' },
  { id: 'objectif-absent', label: 'Absence sur un objectif', roles: BOTH, goal: 'objectifs' },
  { id: 'lane-gagnee', label: 'Lane gagnée', roles: BOTH, positive: true },
]

export const MAX_ERRORS = 3

const tagMap = new Map(DEBRIEF_TAGS.map((t) => [t.id, t]))
export const findTag = (id: string): DebriefTag | undefined => tagMap.get(id)
/** Vrai pour une erreur (connue ou non), faux pour un point positif. */
export const isErrorTag = (id: string): boolean => findTag(id)?.positive !== true
export const tagLabel = (id: string): string => findTag(id)?.label ?? id
/** Erreurs proposées pour un rôle, dans l'ordre de la liste. */
export const errorTagsFor = (role: MyRole): DebriefTag[] => DEBRIEF_TAGS.filter((t) => !t.positive && !t.retired && t.roles.includes(role))
export const positiveTags = (): DebriefTag[] => DEBRIEF_TAGS.filter((t) => t.positive && !t.retired)

export interface Goal {
  id: string
  /** Écrit comme une consigne courte, lisible d'un coup d'œil en jeu. */
  text: string
  /** Proposé dans la liste des classiques. */
  classic?: true
}

export const GOALS: readonly Goal[] = [
  // Objectifs liés à une erreur du débrief.
  { id: 'flash-tot', text: 'Saut éclair pour survivre, avant les PV critiques' },
  { id: 'apres-kill', text: 'Après un kill : pousse ou rentre, ne reste pas' },
  { id: 'attendre-controle', text: "Engage seulement quand son contrôle est parti" },
  { id: 'portee-engage', text: "Reste hors de portée de l'engage du support" },
  { id: 'balise', text: 'Une balise avant de pousser ta vague' },
  { id: 'trade-hors-vague', text: 'Trade seulement hors de sa vague' },
  { id: 'niveaux', text: 'Recule avant ses niveaux 2, 3 et 6' },
  { id: 'roam-vague', text: 'Roam seulement sur une vague poussée' },
  { id: 'recall', text: 'Rentre juste après avoir poussé ta vague' },
  { id: 'farm-tour', text: 'Tous les sbires sous ta tour' },
  { id: 'ulti', text: 'Ultime seulement sur une cible que tu touches à coup sûr' },
  { id: 'tf-attendre', text: 'En teamfight, entre après leurs contrôles' },
  { id: 'side-vision', text: 'Lane de côté seulement avec de la vision' },
  { id: 'objectifs', text: 'Sur place une minute avant chaque objectif' },
  // Classiques, sans lien avec une erreur précise.
  { id: 'cinq-minutes', text: 'Cinq minutes sans mourir, puis encore cinq', classic: true },
  { id: 'minimap', text: "Un coup d'œil à la minimap à chaque vague", classic: true },
  { id: 'cs', text: '70 sbires à 10 minutes', classic: true },
  { id: 'chat', text: 'Chat coupé, les pings suffisent', classic: true },
  { id: 'plan', text: 'Joue le plan de la fiche, même en retard', classic: true },
]

const goalMap = new Map(GOALS.map((g) => [g.id, g]))
export const findGoal = (id: string | null | undefined): Goal | undefined => (id ? goalMap.get(id) : undefined)
export const classicGoals = (): Goal[] => GOALS.filter((g) => g.classic)
/** Objectif proposé pour une erreur. */
export const goalForTag = (tag: string): Goal | undefined => findGoal(findTag(tag)?.goal)

/**
 * Phrases de reset après une mort, dans l'esprit de la leçon « Tilt : tes règles d'arrêt ».
 * Jamais de conseil sur la partie en cours : une respiration, puis ton propre plan.
 */
export const RESET_LINES: readonly string[] = [
  'Souffle. Une grande expiration, les mains hors du clavier.',
  "Nomme l'erreur en une phrase, sans adjectif. Puis passe à la suite.",
  'Rien à corriger ? Alors rien à changer : continue ton plan.',
  'Une mort ne perd pas une partie. La suivante se joue maintenant.',
  'Pas de revanche tout de suite. Reviens à ce que tu contrôles.',
  'Coupe le chat si besoin. Les pings suffisent.',
  'Relis le Danger de la fiche pendant le chrono de mort.',
]
