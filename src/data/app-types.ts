/**
 * Formes des données générées par `scripts/build-data.ts` et lues par l'app
 * (et par tout consommateur externe via `public/data/*.json`).
 *
 * Uniquement des types : aucun code, aucun import de zod à l'exécution.
 */
import type {
  ChampionEntry, Draft, EnemyRole, Guide, Item, Lesson, Matchup, MatchupStats, MyRole,
  Otp, Pools, Postgame, RuneList, Source, Summoner,
} from './schema.ts'
import type { DifficultyLevel } from './constants.ts'

export type { DifficultyLevel }
export type SpellKeyId = 'P' | 'Q' | 'W' | 'E' | 'R'
export type LaneRoleId = 'top' | 'jungle' | 'mid' | 'adc' | 'support'

/** Sort d'un kit, réduit à ce que l'app affiche. */
export interface SlimSpell {
  key: 'Q' | 'W' | 'E' | 'R'
  name: string
  /** Cooldown par rang, tel que fourni par Data Dragon : "12" ou "9/8/7/6/5". */
  cooldown: string
  description: string
}

export interface SlimKit {
  id: string
  attackRange?: number
  passive: { name: string; description: string }
  spells: SlimSpell[]
  /**
   * Touches dont l'icône existe dans ce build, servie sous `img/spells/<id>-<touche>.webp` ("PQWER").
   * Absent : aucune icône, l'app montre la touche. Les icônes de sorts ne sont pas précachées.
   */
  icons?: string
}

/** Entrée de la liste des fiches : de quoi afficher une tuile sans charger le lot du champion. */
export interface SheetRef {
  me: string
  enemy: string
  role: EnemyRole
  difficulty: DifficultyLevel
  verdict: string
  patch: string
  draft?: boolean
}

export interface GuideRef {
  id: string
  role: MyRole
  patch: string
  tagline: string
  draft?: boolean
  bans: { champion: string; why: string }[]
}

export interface LessonRef {
  id: string
  title: string
  category: Lesson['category']
  forRole: Lesson['forRole']
  summary: string
  quiz: number
  draft?: boolean
}

/**
 * Images réellement présentes dans `public/img` au moment du build, par id.
 * Chacune est servie sous `img/<type>/<id>.webp` (voir `IMAGE_EXT`).
 */
export interface ImageManifest {
  champions: string[]
  items: number[]
  runes: number[]
  summoners: string[]
}

export type ImageKind = keyof ImageManifest

/** Extension des icônes de `public/img` : la synchro Data Dragon convertit tout en WebP. */
export const IMAGE_EXT = '.webp'

/** Petit index chargé au démarrage. */
export interface AppIndex {
  schema: 1
  /** Patch du contenu au format joueur ("26.24"), ou null si inconnu. */
  patch: string | null
  /** Version Data Dragon ("16.24.1"), ou null. */
  ddragon: string | null
  /** Vrai si les contenus `draft: true` sont inclus. */
  drafts: boolean
  mine: { id: string; role: MyRole }[]
  champions: ChampionEntry[]
  pools: Pools | null
  sheets: SheetRef[]
  guides: GuideRef[]
  lessons: LessonRef[]
  /** Présence des contenus de la section Apprendre. */
  learn: { draft: boolean; postgame: boolean }
  summoners: Summoner[]
  items: Item[]
  runes: RuneList | null
  sources: Source[]
  images: ImageManifest
}

/** Sort d'un autre champion cité dans un guide ou une leçon : de quoi afficher sa touche. */
export interface SpellRef {
  name: string
  key: SpellKeyId
  champion: string
}

/** Lot d'un de mes champions, chargé à la demande. */
export interface ChampionBundle {
  schema: 1
  id: string
  role: MyRole
  guide: Guide | null
  /** Ce que jouent les OTP et leurs adaptations : la page « Build selon la game ». */
  otp: Otp | null
  sheets: Matchup[]
  stats: MatchupStats | null
  /** Kits réduits de mon champion et de chaque adversaire ayant une fiche. */
  kits: Record<string, SlimKit>
  /** Sorts d'autres champions cités dans le guide. */
  refs: SpellRef[]
}

/** Contenu de la section Apprendre, chargé à la demande. */
export interface LearnBundle {
  schema: 1
  lessons: Lesson[]
  draft: Draft | null
  postgame: Postgame | null
  /** Sorts cités dans les leçons, l'aide à la draft et les bans conseillés. */
  refs: SpellRef[]
}

export const EMPTY_INDEX: AppIndex = {
  schema: 1,
  patch: null,
  ddragon: null,
  drafts: false,
  mine: [],
  champions: [],
  pools: null,
  sheets: [],
  guides: [],
  lessons: [],
  learn: { draft: false, postgame: false },
  summoners: [],
  items: [],
  runes: null,
  sources: [],
  images: { champions: [], items: [], runes: [], summoners: [] },
}
