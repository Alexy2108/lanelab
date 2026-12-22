/**
 * Prépare le contenu de `data/` pour l'app et pour les consommateurs externes.
 *
 *   node scripts/build-data.ts            dev : brouillons inclus
 *   node scripts/build-data.ts --prod     production : brouillons exclus (sauf LANELAB_DRAFTS=1)
 *   node scripts/build-data.ts --strict   échoue si un fichier est invalide
 *
 * Sorties (ignorées par git) :
 *   src/generated/index.json              petit index chargé au démarrage
 *   src/generated/champions/<Id>.json     un lot par champion joué (fiches, guide, stats, kits)
 *   src/generated/learn.json              leçons, aide à la draft, checklist d'après-game
 *   public/data/…                         les mêmes JSON + game.json, pour un futur overlay PC
 *
 * Le script ne plante jamais sur un fichier absent, partiel ou invalide : il l'ignore
 * avec un avertissement. D'autres outils écrivent dans `data/` pendant qu'il tourne.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ZodType } from 'zod'
import { IMAGE_EXT } from '../src/data/app-types.ts'
import type {
  AppIndex, ChampionBundle, GuideRef, ImageManifest, LearnBundle, LessonRef, SheetRef, SlimKit,
} from '../src/data/app-types.ts'
import {
  ChampionList, Draft, Guide, ItemList, Kit, Lesson, Matchup, MatchupStats, MY_CHAMPIONS,
  Otp, Pools, Postgame, RuneList, SourceList, SummonerList,
} from '../src/data/schema.ts'
import type * as S from '../src/data/schema.ts'
import { citedSpells } from '../src/lib/spells.ts'

// ───────────────────────────── types ───────────────────────────────────────

/** Tout le contenu valide trouvé dans `data/`. */
export interface Content {
  champions: S.ChampionList | null
  kits: S.Kit[]
  items: S.ItemList | null
  runes: S.RuneList | null
  summoners: S.SummonerList | null
  pools: S.Pools | null
  sources: S.Source[]
  guides: S.Guide[]
  otp: S.Otp[]
  matchups: S.Matchup[]
  stats: S.MatchupStats[]
  lessons: S.Lesson[]
  draft: S.Draft | null
  postgame: S.Postgame | null
}

export interface BuildOptions {
  /** Inclure les contenus `draft: true`. */
  drafts: boolean
  images?: ImageManifest
  /** Icônes de sorts présentes : id du champion → touches ("PQWER"). Voir `scanSpellIcons`. */
  spellIcons?: ReadonlyMap<string, string>
}

export interface BuildOutput {
  index: AppIndex
  bundles: ChampionBundle[]
  learn: LearnBundle
  game: GameData
}

/** Données de jeu complètes, pour les consommateurs externes (`public/data/game.json`). */
export interface GameData {
  schema: 1
  patch: string | null
  ddragon: string | null
  champions: S.ChampionEntry[]
  kits: Record<string, S.Kit>
  items: S.Item[]
  runes: S.RuneList | null
  summoners: S.Summoner[]
  pools: S.Pools | null
}

export const EMPTY_CONTENT: Content = {
  champions: null, kits: [], items: null, runes: null, summoners: null, pools: null,
  sources: [], guides: [], otp: [], matchups: [], stats: [], lessons: [], draft: null, postgame: null,
}

// ───────────────────────────── transformations pures ───────────────────────

const ENEMY_ROLE_ORDER = { mid: 0, adc: 1, support: 2 } as const
const CATEGORY_ORDER = { lane: 0, combat: 1, macro: 2, mental: 3 } as const

/** Réduit un kit à ce que l'app affiche (noms, cooldowns, descriptions). */
export function slimKit(kit: S.Kit, icons?: string): SlimKit {
  const slim: SlimKit = {
    id: kit.id,
    passive: { name: kit.passive.name, description: kit.passive.description },
    spells: kit.spells.map((s) => ({ key: s.key, name: s.name, cooldown: s.cooldown, description: s.description })),
  }
  if (kit.attackRange !== undefined) slim.attackRange = kit.attackRange
  if (icons) slim.icons = icons
  return slim
}

const isDraft = (x: { draft?: boolean | undefined }) => x.draft === true

/** Retire les contenus provisoires quand `drafts` est faux. */
export function filterDrafts(content: Content, drafts: boolean): Content {
  if (drafts) return content
  return {
    ...content,
    guides: content.guides.filter((g) => !isDraft(g)),
    matchups: content.matchups.filter((m) => !isDraft(m)),
    lessons: content.lessons.filter((l) => !isDraft(l)),
    draft: content.draft && !isDraft(content.draft) ? content.draft : null,
    postgame: content.postgame && !isDraft(content.postgame) ? content.postgame : null,
  }
}

export function sheetRef(m: S.Matchup): SheetRef {
  const ref: SheetRef = {
    me: m.me,
    enemy: m.enemy,
    role: m.role,
    difficulty: m.difficulty as SheetRef['difficulty'],
    verdict: m.verdict,
    patch: m.patch,
  }
  if (m.draft) ref.draft = true
  return ref
}

export function guideRef(g: S.Guide): GuideRef {
  const ref: GuideRef = { id: g.id, role: g.role, patch: g.patch, tagline: g.tagline, bans: g.draft_advice.bans }
  if (g.draft) ref.draft = true
  return ref
}

export function lessonRef(l: S.Lesson): LessonRef {
  const ref: LessonRef = {
    id: l.id, title: l.title, category: l.category, forRole: l.forRole, summary: l.summary, quiz: l.quiz.length,
  }
  if (l.draft) ref.draft = true
  return ref
}

/** Fiches dédoublonnées (me + rôle + adversaire) et triées de façon stable. */
export function normaliseMatchups(matchups: S.Matchup[]): S.Matchup[] {
  const mine = new Map(MY_CHAMPIONS.map((c, i) => [c.id, i]))
  const seen = new Set<string>()
  const out: S.Matchup[] = []
  for (const m of matchups) {
    const key = `${m.me}/${m.role}/${m.enemy}`
    if (seen.has(key) || !mine.has(m.me)) continue
    seen.add(key)
    out.push(m)
  }
  return out.sort(
    (a, b) =>
      mine.get(a.me)! - mine.get(b.me)! ||
      ENEMY_ROLE_ORDER[a.role] - ENEMY_ROLE_ORDER[b.role] ||
      a.enemy.localeCompare(b.enemy),
  )
}

/** Patch le plus récent d'une liste ("26.9" < "26.24"). */
export function latestPatch(patches: string[]): string | null {
  let best: string | null = null
  let bestN = -1
  for (const p of patches) {
    const [a, b] = p.split('.').map(Number)
    const n = (a ?? 0) * 100 + (b ?? 0)
    if (n > bestN) {
      bestN = n
      best = p
    }
  }
  return best
}

/** Tous les textes d'un contenu, à plat. */
export function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(textsOf)
  return []
}

/** Construit toutes les sorties à partir du contenu valide. */
export function build(raw: Content, options: BuildOptions): BuildOutput {
  const content = filterDrafts(raw, options.drafts)
  const matchups = normaliseMatchups(content.matchups)
  const kitById = new Map(content.kits.map((k) => [k.id, k]))
  const guideById = new Map(content.guides.map((g) => [g.id, g]))
  const statsById = new Map(content.stats.map((s) => [s.me, s]))
  const otpById = new Map(content.otp.map((o) => [o.id, o]))
  // Par catégorie, puis dans l'ordre d'apprentissage (`order`), puis par titre.
  const lessons = [...content.lessons].sort(
    (a, b) =>
      CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] ||
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      a.title.localeCompare(b.title, 'fr'),
  )

  // Sorts d'autres champions cités par les guides et les leçons, pour afficher leur touche.
  const nameById = new Map((content.champions?.champions ?? []).map((c) => [c.id, c.name]))
  const nameOf = (id: string) => nameById.get(id) ?? id
  const allKits = content.kits.map((k) => slimKit(k))
  const ignore = [
    ...(content.items?.items ?? []).map((i) => i.name),
    ...(content.summoners?.summoners ?? []).map((s) => s.name),
    ...(content.runes?.trees ?? []).flatMap((t) => [t.name, ...t.slots.flat().map((r) => r.name)]),
  ]
  // Un ban parle du champion banni sans toujours le nommer dans son texte : on l'ajoute devant.
  const banTexts = (g: S.Guide) => g.draft_advice.bans.map((b) => `${nameOf(b.champion)} : ${b.why}`)
  const guideRefs = (g: S.Guide) => citedSpells([...textsOf([g, otpById.get(g.id)]), ...banTexts(g)], allKits, { skip: [g.id], ignore, nameOf })
  const learnRefs = citedSpells([...textsOf([content.lessons, content.draft, content.postgame]), ...content.guides.flatMap(banTexts)], allKits, {
    mine: MY_CHAMPIONS.map((c) => c.id), ignore, nameOf,
  })

  const bundles: ChampionBundle[] = MY_CHAMPIONS.map(({ id, role }) => {
    const sheets = matchups.filter((m) => m.me === id)
    const kits: Record<string, SlimKit> = {}
    for (const champ of [id, ...sheets.map((s) => s.enemy)]) {
      const kit = kitById.get(champ)
      if (kit && !kits[champ]) kits[champ] = slimKit(kit, options.spellIcons?.get(champ))
    }
    const guide = guideById.get(id) ?? null
    const otp = guide ? (otpById.get(id) ?? null) : null
    return { schema: 1, id, role, guide, otp, sheets, stats: statsById.get(id) ?? null, kits, refs: guide ? guideRefs(guide) : [] }
  })

  const patch =
    content.champions?.patch ??
    latestPatch([...matchups.map((m) => m.patch), ...content.guides.map((g) => g.patch)])

  const index: AppIndex = {
    schema: 1,
    patch,
    ddragon: content.champions?.version ?? null,
    drafts: options.drafts,
    mine: MY_CHAMPIONS.map((c) => ({ id: c.id, role: c.role })),
    champions: content.champions?.champions ?? [],
    pools: content.pools,
    sheets: matchups.map(sheetRef),
    guides: MY_CHAMPIONS.flatMap(({ id }) => (guideById.has(id) ? [guideRef(guideById.get(id)!)] : [])),
    lessons: lessons.map(lessonRef),
    learn: { draft: content.draft !== null, postgame: content.postgame !== null },
    summoners: content.summoners?.summoners ?? [],
    items: content.items?.items ?? [],
    runes: content.runes,
    sources: content.sources,
    images: options.images ?? { champions: [], items: [], runes: [], summoners: [] },
  }

  const game: GameData = {
    schema: 1,
    patch,
    ddragon: content.champions?.version ?? null,
    champions: content.champions?.champions ?? [],
    kits: Object.fromEntries([...content.kits].sort((a, b) => a.id.localeCompare(b.id)).map((k) => [k.id, k])),
    items: content.items?.items ?? [],
    runes: content.runes,
    summoners: content.summoners?.summoners ?? [],
    pools: content.pools,
  }

  return { index, bundles, learn: { schema: 1, lessons, draft: content.draft, postgame: content.postgame, refs: learnRefs }, game }
}

// ───────────────────────────── lecture de data/ ────────────────────────────

export interface ReadResult {
  content: Content
  /** Fichiers ignorés (illisibles ou invalides), avec la raison. */
  skipped: { file: string; reason: string }[]
}

const listJson = (dir: string): string[] => {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f))
  } catch {
    return []
  }
}
const listDirs = (dir: string): string[] => {
  try {
    return readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort()
  } catch {
    return []
  }
}

/** Lit et valide tout `data/`. Ne lève jamais : ce qui est invalide est listé dans `skipped`. */
export function readContent(dataDir: string): ReadResult {
  const skipped: ReadResult['skipped'] = []
  const load = <T>(schema: ZodType<T>, file: string): T | null => {
    if (!existsSync(file)) return null
    let raw: unknown
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'))
    } catch (e) {
      skipped.push({ file, reason: `JSON illisible (${(e as Error).message})` })
      return null
    }
    const res = schema.safeParse(raw)
    if (!res.success) {
      const first = res.error.issues[0]
      const where = first?.path.join('.') ?? ''
      skipped.push({ file, reason: `invalide${where ? ` (${where})` : ''} : ${first?.message ?? 'schéma non respecté'}` })
      return null
    }
    return res.data
  }
  const loadAll = <T>(schema: ZodType<T>, dir: string): T[] =>
    listJson(dir).flatMap((f) => {
      const v = load(schema, f)
      return v === null ? [] : [v]
    })

  const game = join(dataDir, 'game')
  const content: Content = {
    champions: load(ChampionList, join(game, 'champions.json')),
    kits: loadAll(Kit, join(game, 'kits')),
    items: load(ItemList, join(game, 'items.json')),
    runes: load(RuneList, join(game, 'runes.json')),
    summoners: load(SummonerList, join(game, 'summoners.json')),
    pools: load(Pools, join(game, 'pools.json')),
    sources: load(SourceList, join(dataDir, 'sources.json')) ?? [],
    guides: loadAll(Guide, join(dataDir, 'guides')),
    otp: loadAll(Otp, join(dataDir, 'otp')),
    matchups: listDirs(join(dataDir, 'matchups')).flatMap((me) => loadAll(Matchup, join(dataDir, 'matchups', me))),
    stats: loadAll(MatchupStats, join(dataDir, 'stats')),
    lessons: loadAll(Lesson, join(dataDir, 'learn', 'lessons')),
    draft: load(Draft, join(dataDir, 'learn', 'draft.json')),
    postgame: load(Postgame, join(dataDir, 'learn', 'postgame.json')),
  }
  return { content, skipped }
}

/**
 * Liste les images présentes dans `public/img` (téléchargées et converties par `npm run sync`).
 * Seul le format de l'app compte : un fichier d'un autre format n'est jamais annoncé.
 */
export function scanImages(imgDir: string): ImageManifest {
  const names = (sub: string): string[] => {
    try {
      return readdirSync(join(imgDir, sub))
        .filter((f) => f.endsWith(IMAGE_EXT) && statSync(join(imgDir, sub, f)).size > 0)
        .map((f) => f.slice(0, -IMAGE_EXT.length))
        .sort()
    } catch {
      return []
    }
  }
  const ids = (sub: string) => names(sub).map(Number).filter(Number.isInteger).sort((a, b) => a - b)
  return { champions: names('champions'), items: ids('items'), runes: ids('runes'), summoners: names('summoners') }
}

const SPELL_ICON = /^(.+)-([PQWER])$/

/**
 * Icônes de sorts présentes dans `public/img/spells` (`Ahri-Q.webp`…), par champion : "PQWER" s'il
 * a les cinq. Elles ne vont pas dans l'index (865 noms) : chaque kit embarqué dit les siennes.
 */
export function scanSpellIcons(imgDir: string): Map<string, string> {
  const out = new Map<string, string>()
  let files: string[]
  try {
    files = readdirSync(join(imgDir, 'spells'))
  } catch {
    return out
  }
  for (const f of files.sort()) {
    if (!f.endsWith(IMAGE_EXT) || statSync(join(imgDir, 'spells', f)).size === 0) continue
    const m = SPELL_ICON.exec(f.slice(0, -IMAGE_EXT.length))
    if (m) out.set(m[1]!, (out.get(m[1]!) ?? '') + m[2]!)
  }
  for (const [id, keys] of out) out.set(id, [...'PQWER'].filter((k) => keys.includes(k)).join(''))
  return out
}

// ───────────────────────────── écriture ────────────────────────────────────

/** Écrit un JSON seulement s'il a changé (évite des rechargements inutiles en dev). */
function writeJson(file: string, value: unknown): boolean {
  const text = JSON.stringify(value)
  try {
    if (readFileSync(file, 'utf8') === text) return false
  } catch {
    // fichier absent : on l'écrit
  }
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, file)
  return true
}

/** Supprime les JSON de `dir` (récursif) qui ne font pas partie de `keep`. */
function prune(dir: string, keep: Set<string>): void {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return
  }
  for (const name of entries) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) prune(full, keep)
    else if ((name.endsWith('.json') || name.endsWith('.tmp')) && !keep.has(full)) rmSync(full, { force: true })
  }
}

export interface RunOptions {
  root: string
  prod: boolean
  /** Dossier de contenu, par défaut `<root>/data` (ou la variable LANELAB_DATA, pour tester avec un autre contenu). */
  dataDir?: string
  drafts?: boolean
  strict?: boolean
  quiet?: boolean
}

/** Lit `data/`, construit les sorties et les écrit. Renvoie un résumé. */
export function run(options: RunOptions): { output: BuildOutput; skipped: ReadResult['skipped']; written: number } {
  const { root } = options
  const drafts = options.drafts ?? (!options.prod || process.env.LANELAB_DRAFTS === '1')
  const dataDir = options.dataDir ?? (process.env.LANELAB_DATA ? resolve(process.env.LANELAB_DATA) : join(root, 'data'))
  const { content, skipped } = readContent(dataDir)
  const img = join(root, 'public', 'img')
  const output = build(content, { drafts, images: scanImages(img), spellIcons: scanSpellIcons(img) })

  let written = 0
  for (const base of [join(root, 'src', 'generated'), join(root, 'public', 'data')]) {
    const files = new Map<string, unknown>([
      [join(base, 'index.json'), output.index],
      [join(base, 'learn.json'), output.learn],
      ...output.bundles.map((b) => [join(base, 'champions', `${b.id}.json`), b] as [string, unknown]),
    ])
    if (base.endsWith(join('public', 'data'))) files.set(join(base, 'game.json'), output.game)
    for (const [file, value] of files) if (writeJson(file, value)) written++
    prune(base, new Set(files.keys()))
  }

  if (!options.quiet) {
    const rel = (f: string) => relative(root, f)
    for (const s of skipped) console.warn(`[build-data] ignoré : ${rel(s.file)} · ${s.reason}`)
    const { index } = output
    console.log(
      `[build-data] ${index.sheets.length} fiche(s), ${index.guides.length} guide(s), ${index.lessons.length} leçon(s), ` +
        `${content.kits.length} kit(s), ${index.items.length} objet(s), ${index.images.champions.length} icône(s) de champion · ` +
        `brouillons ${drafts ? 'inclus' : 'exclus'}${skipped.length ? ` · ${skipped.length} fichier(s) ignoré(s)` : ''}`,
    )
  }
  return { output, skipped, written }
}

// ───────────────────────────── ligne de commande ───────────────────────────

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const args = process.argv.slice(2)
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const { skipped } = run({ root, prod: args.includes('--prod'), strict: args.includes('--strict') })
  if (args.includes('--strict') && skipped.length > 0) process.exit(1)
}
