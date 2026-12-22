/**
 * Schéma des données Lanelab : source de vérité unique.
 *
 * - Le contenu vit dans `data/` (JSON), en dehors du code de l'app, pour rester
 *   facile à éditer et réutilisable par un futur overlay PC.
 * - `scripts/validate.ts` valide tous les fichiers avec ces schémas.
 * - L'app n'importe que les TYPES (`import type`), donc zod n'alourdit pas le bundle.
 */
import { z } from 'zod'

export const SCHEMA_VERSION = 1

// ───────────────────────────── briques de base ─────────────────────────────

/** Texte nettoyé, borné en longueur (les fiches doivent rester courtes). */
const text = (max: number, min = 3) => z.string().trim().min(min).max(max)
/** Liste de puces. */
const bullets = (min: number, max: number, maxLen = 200) => z.array(text(maxLen, 8)).min(min).max(max)

/** Identifiant Data Dragon d'un champion : "Katarina", "MonkeyKing", "KSante"… */
export const ChampionId = z.string().regex(/^[A-Z][A-Za-z]+$/, 'id Data Dragon attendu (ex. "Ahri", "MonkeyKing")')
/** Identifiant court en kebab-case : "electrocute", "ap-burst"… */
export const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug kebab-case attendu')
/** Patch au format joueur : "26.24". */
export const Patch = z.string().regex(/^\d{2}\.\d{1,2}$/, 'patch attendu au format "26.24"')

export const SpellKey = z.enum(['P', 'Q', 'W', 'E', 'R'])
export const ActiveSpellKey = z.enum(['Q', 'W', 'E', 'R'])
export const BasicSpellKey = z.enum(['Q', 'W', 'E'])
/** Rôle de mon champion. */
export const MyRole = z.enum(['mid', 'adc'])
/** Rôle de l'adversaire décrit par une fiche. En botlane : une fiche par ADC et une par support. */
export const EnemyRole = z.enum(['mid', 'adc', 'support'])
export const LaneRole = z.enum(['top', 'jungle', 'mid', 'adc', 'support'])
export const SummonerKey = z.enum([
  'flash', 'ignite', 'teleport', 'barrier', 'exhaust', 'cleanse', 'heal', 'ghost', 'smite',
])
/** 1 = facile, 2 = favorable, 3 = équilibré (skill matchup), 4 = difficile, 5 = très dur. */
export const Difficulty = z.number().int().min(1).max(5)

export const QA = z.strictObject({
  q: text(180, 10),
  a: text(260, 2),
})

// ───────────────────────────── données de jeu ──────────────────────────────
// Générées depuis Data Dragon (fr_FR) : noms officiels français et cooldowns.

export const KitSpell = z.strictObject({
  key: ActiveSpellKey,
  /** Id Data Dragon du sort : "AhriQ". */
  id: z.string().min(1),
  name: text(80, 2),
  /** Résumé officiel du sort (champ `description` de Data Dragon, sans balises). */
  description: z.string(),
  /** Cooldown par rang, tel que fourni par Data Dragon : "12" ou "9/8/7/6/5". */
  cooldown: z.string(),
  cost: z.string().optional(),
  range: z.string().optional(),
  maxRank: z.number().int().min(1).max(6),
})

export const Kit = z.strictObject({
  id: ChampionId,
  name: text(40, 2),
  title: z.string(),
  /** Classes Data Dragon : Assassin, Mage, Marksman, Fighter, Tank, Support. */
  tags: z.array(z.string()),
  /** Ressource : "Mana", "Énergie", "Aucun coût"… */
  resource: z.string().optional(),
  attackRange: z.number().optional(),
  moveSpeed: z.number().optional(),
  passive: z.strictObject({ name: text(80, 2), description: z.string() }),
  spells: z.array(KitSpell).length(4),
})

export const ChampionEntry = z.strictObject({
  id: ChampionId,
  name: text(40, 2),
  tags: z.array(z.string()),
})
export const ChampionList = z.strictObject({
  /** Version Data Dragon : "16.24.1". */
  version: z.string(),
  patch: Patch,
  champions: z.array(ChampionEntry).min(100),
})

/** Champions réellement joués par rôle, triés du plus joué au moins joué. */
export const PoolEntry = z.strictObject({
  id: ChampionId,
  /** Taux de pick dans ce rôle, en % (ex. 6.4). */
  pick: z.number().min(0).max(100),
})
export const Pools = z.strictObject({
  patch: Patch,
  source: z.string(),
  rank: z.string(),
  mid: z.array(PoolEntry),
  adc: z.array(PoolEntry),
  support: z.array(PoolEntry),
})

export const Item = z.strictObject({
  id: z.number().int(),
  name: text(60, 2),
  gold: z.number().int().min(0),
  /** "starter" | "boots" | "legendary" | "component" | "consumable" */
  kind: z.enum(['starter', 'boots', 'legendary', 'component', 'consumable']),
})
export const ItemList = z.strictObject({ version: z.string(), items: z.array(Item).min(50) })

export const RuneRef = z.strictObject({ id: z.number().int(), key: z.string(), name: text(60, 2) })
export const RuneTree = z.strictObject({
  id: z.number().int(),
  key: z.string(),
  name: text(40, 2),
  /** slots[0] = runes clés (keystones), slots[1..3] = runes mineures. */
  slots: z.array(z.array(RuneRef).min(2)).length(4),
})
export const RuneList = z.strictObject({
  version: z.string(),
  trees: z.array(RuneTree).length(5),
  /** Fragments de stats, par ligne (3 lignes). */
  shards: z.array(z.array(text(60, 2)).min(2)).length(3),
})

export const Summoner = z.strictObject({
  key: SummonerKey,
  /** Id Data Dragon : "SummonerFlash". */
  id: z.string(),
  name: text(40, 2),
  /** Cooldown de base en secondes. */
  cooldown: z.number().int().min(1),
})
export const SummonerList = z.strictObject({ version: z.string(), summoners: z.array(Summoner).min(8) })

// ───────────────────────────── sources ─────────────────────────────────────

export const Source = z.strictObject({
  id: Slug,
  title: text(140),
  author: text(80, 2).optional(),
  url: z.url(),
  kind: z.enum(['sheet', 'guide', 'video', 'stats', 'wiki', 'official']),
  /** Champions concernés (vide = général). */
  champions: z.array(ChampionId).default([]),
  note: text(240).optional(),
})
export const SourceList = z.array(Source)

// ───────────────────────────── guide d'un de mes champions ─────────────────

export const RunePage = z.strictObject({
  id: Slug,
  name: text(40),
  /** Quand prendre cette page. */
  when: text(200),
  primaryTree: text(30),
  keystone: text(50),
  primary: z.array(text(50)).length(3),
  secondaryTree: text(30),
  secondary: z.array(text(50)).length(2),
  shards: z.array(text(60, 2)).length(3),
})

export const StartOption = z.strictObject({
  id: Slug,
  name: text(50),
  items: z.array(text(60)).min(1).max(3),
  when: text(200),
})

export const Build = z.strictObject({
  id: Slug,
  name: text(50),
  when: text(220),
  boots: text(60),
  /** Les 2 à 4 premiers objets, dans l'ordre. */
  core: z.array(text(60)).min(2).max(4),
  /** Suite habituelle après le core. */
  next: z.array(text(60)).max(4),
  situational: z.array(z.strictObject({ item: text(60), when: text(160) })).max(10),
})

export const Combo = z.strictObject({
  name: text(60),
  /** Séquence de touches : "E → W → Q → R". */
  keys: text(100, 1),
  when: text(220),
  note: text(260).optional(),
})

export const Guide = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  id: ChampionId,
  role: MyRole,
  patch: Patch,
  /** Contenu provisoire à réécrire : `validate --strict` le refuse. */
  draft: z.boolean().optional(),
  tagline: text(140),
  identity: bullets(2, 5, 240),
  winConditions: bullets(2, 5, 240),
  strengths: bullets(2, 5, 160),
  weaknesses: bullets(2, 5, 160),
  powerSpikes: z.array(z.strictObject({ when: text(50), what: text(240) })).min(2).max(6),
  skillOrder: z.strictObject({
    /** Ordre des trois premiers niveaux. */
    first: z.array(BasicSpellKey).length(3),
    /** Priorité de max (R dès que possible). */
    max: z.array(BasicSpellKey).length(3),
    note: text(280),
  }),
  combos: z.array(Combo).min(2).max(8),
  runePages: z.array(RunePage).min(1).max(4),
  starts: z.array(StartOption).min(1).max(4),
  builds: z.array(Build).min(1).max(4),
  summoners: z.strictObject({
    default: z.tuple([SummonerKey, SummonerKey]),
    note: text(260),
  }),
  gameplan: z.strictObject({
    early: bullets(2, 5, 260),
    mid: bullets(2, 5, 260),
    late: bullets(2, 5, 260),
  }),
  teamfight: bullets(2, 5, 260),
  mistakes: bullets(3, 6, 220),
  draft_advice: z.strictObject({
    pickWhen: bullets(2, 5, 200),
    avoidWhen: bullets(2, 5, 200),
    bans: z.array(z.strictObject({ champion: ChampionId, why: text(180) })).min(2).max(5),
  }),
  quiz: z.array(QA).min(3).max(12),
  sources: z.array(Slug).default([]),
})

// ───────────────────────────── build selon la game ─────────────────────────

/**
 * Ce qui fait changer un build : la composition adverse, mes alliés, ou la tournure de la partie.
 * `src/lib/plan.ts` reconnaît les premières d'après les champions adverses.
 */
export const Situation = z.enum([
  'tanks', 'squishy', 'ad', 'ap', 'cc', 'dive', 'poke', 'heal', 'shield', 'ally-ad', 'ally-ap', 'ahead', 'behind',
])

/**
 * Une adaptation : une situation (ou des champions précis en face), ce qu'elle change, et pourquoi.
 * Les règles sont lues dans l'ordre du fichier : la première qui change une chose l'emporte.
 */
export const BuildRule = z.strictObject({
  when: Situation.optional(),
  /** Au moins un de ces champions est en face. */
  enemies: z.array(ChampionId).min(1).optional(),
  /** Builds du guide concernés (absent : tous). */
  builds: z.array(Slug).min(1).optional(),
  /** Changement de plan : ids du guide. */
  runes: Slug.optional(),
  build: Slug.optional(),
  /** Départ conseillé, seulement quand aucune fiche ne donne celui de la lane. */
  start: Slug.optional(),
  /** Remplace le sort d'invocateur qui accompagne Saut éclair. */
  summoner: SummonerKey.optional(),
  boots: text(60).optional(),
  /** Un objet à sa place dans l'ordre d'achat (1 à 5, bottes à part). */
  item: text(60).optional(),
  at: z.number().int().min(1).max(5).optional(),
  /** Objet qu'il remplace (absent : le dernier du build). */
  instead: text(60).optional(),
  why: text(220, 15),
  /** `otp` : vu dans les games ou les guides de joueurs du champion. `logic` : conseil général. */
  basis: z.enum(['otp', 'logic']),
  sources: z.array(Slug).default([]),
})

/** Ce que jouent les OTP d'un de mes champions, et comment ils adaptent. */
export const Otp = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  id: ChampionId,
  patch: Patch,
  /** Ce que disent les games et les guides des OTP. */
  facts: bullets(2, 5, 240),
  players: z
    .array(
      z.strictObject({
        name: text(40, 2),
        /** Rang tel qu'annoncé par la source : « Challenger EUW », « Grandmaster annoncé ». */
        rank: text(60),
        plays: text(220),
        source: Slug,
      }),
    )
    .min(1)
    .max(5),
  rules: z.array(BuildRule).min(4).max(30),
})

// ───────────────────────────── fiche de matchup ────────────────────────────

export const Matchup = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  /** Mon champion. */
  me: ChampionId,
  /** L'adversaire décrit par la fiche. */
  enemy: ChampionId,
  /** Rôle de l'adversaire : "mid", ou en botlane "adc" / "support". */
  role: EnemyRole,
  patch: Patch,
  /** Contenu provisoire à réécrire : `validate --strict` le refuse. */
  draft: z.boolean().optional(),
  difficulty: Difficulty,

  // ── L'essentiel : lisible en 20 secondes (champ select, mort, base) ──
  /** Une phrase : qui a l'avantage et pourquoi. */
  verdict: text(160, 20),
  /** Exactement 3 consignes, courtes et actionnables. */
  keys: z.array(text(130, 15)).length(3),
  /** LE truc à respecter absolument (sort, fenêtre, niveau). */
  danger: text(170, 15),
  /** Quand tu peux trade ou all-in. */
  window: text(170, 15),

  setup: z.strictObject({
    /** Id d'une page de runes du guide de `me`. */
    runes: Slug,
    runesNote: text(160).optional(),
    summoners: z.tuple([SummonerKey, SummonerKey]),
    /** Id d'un départ (`starts`) du guide de `me`. */
    start: Slug,
    /** Id d'un build du guide de `me`. */
    build: Slug,
    /** Ajustement propre à ce matchup (ex. "Sablier de Zhonya en 2e"). */
    buildNote: text(200).optional(),
  }),

  // ── Le détail : pour réviser entre les games ou après une défaite ──
  phases: z.strictObject({
    /** Niveaux 1 à 5. */
    early: bullets(2, 4, 240),
    /** Niveau 6 jusqu'à la fin de la phase de lane. */
    mid: bullets(2, 4, 240),
    /** Après la lane : sidelane, escarmouches, teamfights contre ce champion. */
    late: bullets(1, 3, 240),
  }),
  /** Comment trade. */
  trading: bullets(2, 4, 240),
  /** Conditions de kill / all-in. */
  killWindow: bullets(1, 3, 240),
  /** Ce que l'adversaire cherche à faire contre toi. */
  enemyPlan: text(360, 30),
  /** Sorts adverses à surveiller. Le nom et le cooldown viennent des kits. */
  track: z.array(z.strictObject({ key: SpellKey, why: text(160, 10) })).min(1).max(3),
  /** Erreurs fréquentes dans ce matchup. */
  mistakes: bullets(2, 3, 200),
  /** Flashcards de révision. */
  quiz: z.array(QA).min(2).max(3),
  sources: z.array(Slug).default([]),
})

// ───────────────────────────── stats de matchups ───────────────────────────

export const MatchupStats = z.strictObject({
  me: ChampionId,
  patch: Patch,
  source: Slug,
  /** Tranche de rang de l'échantillon : "Émeraude+", "Tous rangs"… */
  rank: z.string(),
  rows: z.array(
    z.strictObject({
      enemy: ChampionId,
      role: EnemyRole,
      /** Winrate de `me` contre `enemy`, en %. */
      winrate: z.number().min(20).max(80),
      games: z.number().int().min(0),
    }),
  ),
})

// ───────────────────────────── apprendre ───────────────────────────────────

export const LessonBlock = z.union([
  z.strictObject({ p: text(700, 10) }),
  z.strictObject({ list: bullets(2, 8, 280) }),
  z.strictObject({ tip: text(360, 10) }),
  z.strictObject({ warn: text(360, 10) }),
])

export const Lesson = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  id: Slug,
  title: text(70),
  category: z.enum(['lane', 'macro', 'combat', 'mental']),
  /** À qui s'adresse la leçon. */
  forRole: z.enum(['all', 'mid', 'adc']),
  /**
   * Place dans l'ordre d'apprentissage de sa catégorie (les plus petits d'abord, de 10 en 10 pour
   * pouvoir en glisser une entre deux). Sans ordre, la leçon vient après, par titre.
   */
  order: z.number().int().min(0).max(999).optional(),
  patch: Patch,
  draft: z.boolean().optional(),
  /** L'idée en une phrase. */
  summary: text(200),
  /** À retenir, en 2 à 4 puces. */
  tldr: bullets(2, 4, 200),
  sections: z
    .array(z.strictObject({ title: text(70), body: z.array(LessonBlock).min(1).max(8) }))
    .min(1)
    .max(8),
  quiz: z.array(QA).max(6).default([]),
  sources: z.array(Slug).default([]),
})

/** Checklist d'après-game : quelques questions qui mènent à un diagnostic. */
export const Postgame = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  draft: z.boolean().optional(),
  intro: text(300),
  questions: z
    .array(
      z.strictObject({
        id: Slug,
        question: text(180),
        help: text(300).optional(),
        answers: z
          .array(
            z.strictObject({
              label: text(90, 2),
              /** Vrai si cette réponse révèle un point à travailler. */
              flag: z.boolean().default(false),
              diagnosis: text(360).optional(),
              /** Leçons conseillées (ids de `data/learn/lessons`). */
              lessons: z.array(Slug).default([]),
            }),
          )
          .min(2)
          .max(5),
      }),
    )
    .min(4)
    .max(8),
})

/** Traits de composition utilisés par l'aide à la draft. */
export const DraftTrait = z.strictObject({
  id: Slug,
  name: text(40),
  description: text(200),
})
export const Draft = z.strictObject({
  schema: z.literal(SCHEMA_VERSION),
  draft: z.boolean().optional(),
  /** Principes généraux de draft, en clair. */
  principles: bullets(3, 8, 260),
  traits: z.array(DraftTrait).min(4).max(20),
  /** Pour chacun de mes champions : contre quoi il brille, contre quoi il souffre. */
  mine: z.record(
    ChampionId,
    z.strictObject({
      goodInto: z.array(z.strictObject({ trait: Slug, why: text(180) })).max(8),
      badInto: z.array(z.strictObject({ trait: Slug, why: text(180) })).max(8),
    }),
  ),
  /** Traits de chaque champion du jeu. */
  champions: z.record(ChampionId, z.array(Slug)),
  /** Type de dégâts dominant. Les champions absents des deux listes font surtout des dégâts physiques. */
  damage: z.strictObject({ magic: z.array(ChampionId), mixed: z.array(ChampionId) }),
})

// ───────────────────────────── types ───────────────────────────────────────

export type ChampionId = z.infer<typeof ChampionId>
export type SpellKey = z.infer<typeof SpellKey>
export type MyRole = z.infer<typeof MyRole>
export type EnemyRole = z.infer<typeof EnemyRole>
export type SummonerKey = z.infer<typeof SummonerKey>
export type Difficulty = 1 | 2 | 3 | 4 | 5
export type QA = z.infer<typeof QA>
export type Kit = z.infer<typeof Kit>
export type KitSpell = z.infer<typeof KitSpell>
export type ChampionEntry = z.infer<typeof ChampionEntry>
export type ChampionList = z.infer<typeof ChampionList>
export type Pools = z.infer<typeof Pools>
export type Item = z.infer<typeof Item>
export type ItemList = z.infer<typeof ItemList>
export type RuneTree = z.infer<typeof RuneTree>
export type RuneList = z.infer<typeof RuneList>
export type Summoner = z.infer<typeof Summoner>
export type SummonerList = z.infer<typeof SummonerList>
export type Source = z.infer<typeof Source>
export type RunePage = z.infer<typeof RunePage>
export type StartOption = z.infer<typeof StartOption>
export type Build = z.infer<typeof Build>
export type Combo = z.infer<typeof Combo>
export type Guide = z.infer<typeof Guide>
export type Situation = z.infer<typeof Situation>
export type BuildRule = z.infer<typeof BuildRule>
export type Otp = z.infer<typeof Otp>
export type Matchup = z.infer<typeof Matchup>
export type MatchupStats = z.infer<typeof MatchupStats>
export type Lesson = z.infer<typeof Lesson>
export type LessonBlock = z.infer<typeof LessonBlock>
export type Postgame = z.infer<typeof Postgame>
export type Draft = z.infer<typeof Draft>

// Constantes sans zod : définies dans `constants.ts` pour que l'app puisse les importer
// sans embarquer zod, et réexportées ici pour les scripts.
export { DIFFICULTY_LABELS, EXCLUSIVE_ITEMS, MY_CHAMPIONS } from './constants.ts'
