/**
 * Build selon la game : part du setup de la lane (la fiche, sinon le guide), puis applique ce que
 * font les OTP selon l'équipe adverse, mes alliés et la tournure de la partie (`data/otp`).
 *
 * Pur et sans hasard : chaque changement garde la règle qui l'explique, pour l'afficher à côté.
 */
import { EXCLUSIVE_ITEMS } from '../data/constants.ts'
import type { Build, BuildRule, Draft, Guide, Matchup, MyRole, Otp, RunePage, Situation, StartOption, SummonerKey } from '../data/schema.ts'

export type Pace = 'ahead' | 'even' | 'behind'

/** Situations qui se lisent dans l'équipe adverse, dans l'ordre d'affichage. */
export const ENEMY_SITUATIONS = ['tanks', 'squishy', 'dive', 'cc', 'poke', 'ad', 'ap', 'heal', 'shield'] as const satisfies readonly Situation[]
/** Situations que seul le joueur connaît : ses alliés. */
export const ALLY_SITUATIONS = ['ally-ad', 'ally-ap'] as const satisfies readonly Situation[]

export const SITUATION_LABELS: Record<Situation, string> = {
  tanks: 'Tanks',
  squishy: 'Équipe fragile',
  dive: 'Plongeurs',
  cc: 'Contrôles',
  poke: 'Poke',
  ad: 'Surtout AD',
  ap: 'Surtout AP',
  heal: 'Gros soins',
  shield: 'Boucliers',
  'ally-ad': 'Mes alliés sont tous AD',
  'ally-ap': 'Mes alliés sont tous AP',
  ahead: 'En avance',
  behind: 'En retard',
}

// ───────────────────────────── lire l'équipe adverse ───────────────────────

export interface Detection {
  /** Vrai si l'équipe adverse remplit la condition. */
  on: boolean
  /** Champions adverses en cause, qu'ils suffisent ou non. */
  enemies: string[]
}

/** À partir de combien d'ennemis chaque trait change un build. Un ADC meurt plus vite : deux plongeurs suffisent. */
const DIVERS: Record<MyRole, number> = { mid: 3, adc: 2 }
const NEEDED = { tanks: 2, fragile: 3, cc: 3, poke: 2, heal: 2, shield: 1, magic: 3, physical: 4 }

/** Lit l'équipe adverse avec les traits de l'aide à la draft. Avec peu de picks visibles, presque rien ne s'allume. */
export function detect(enemies: readonly string[], role: MyRole, draft: Draft | null): Map<Situation, Detection> {
  const traits = (id: string) => draft?.champions[id] ?? []
  const having = (...ids: string[]) => enemies.filter((e) => ids.some((t) => traits(e).includes(t)))
  /** Total des points d'une liste de champions. */
  const sum = (list: string[], points: (id: string) => number) => list.reduce((n, id) => n + points(id), 0)

  const tanks = having('tank')
  const fragile = having('fragile')
  const dive = having('dive')
  const cc = having('cc-cible', 'cc-masse')
  const poke = having('poke')
  const heal = having('soin')
  const shield = having('enchanteur')
  const known = enemies.filter((e) => draft && e in draft.champions)
  const magic = known.filter((e) => draft!.damage.magic.includes(e))
  const physical = known.filter((e) => !magic.includes(e) && !draft!.damage.mixed.includes(e))

  return new Map<Situation, Detection>([
    ['tanks', { on: tanks.length >= NEEDED.tanks, enemies: tanks }],
    ['squishy', { on: fragile.length >= NEEDED.fragile && tanks.length < 2, enemies: fragile }],
    ['dive', { on: dive.length >= DIVERS[role], enemies: dive }],
    // Un champion qui enchaîne trois contrôles à lui seul compte double.
    ['cc', { on: sum(cc, (id) => (traits(id).includes('cc-masse') ? 2 : 1)) >= NEEDED.cc, enemies: cc }],
    ['poke', { on: poke.length >= NEEDED.poke, enemies: poke }],
    ['ad', { on: physical.length >= NEEDED.physical, enemies: physical }],
    ['ap', { on: magic.length >= NEEDED.magic && magic.length > physical.length, enemies: magic }],
    // Un enchanteur qui soigne (Soraka, Yuumi, Sona) suffit à lui seul.
    ['heal', { on: sum(heal, (id) => (traits(id).includes('enchanteur') ? 2 : 1)) >= NEEDED.heal, enemies: heal }],
    ['shield', { on: shield.length >= NEEDED.shield, enemies: shield }],
  ])
}

// ───────────────────────────── point de départ ─────────────────────────────

/** Une valeur du setup, et l'adversaire de lane qui la justifie si elle vient de sa fiche. */
export interface Based<T> {
  value: T
  lane?: string
}

export interface PlanBase {
  runes: Based<string>
  build: Based<string>
  start: Based<string>
  summoners: Based<[SummonerKey, SummonerKey]>
  /** Vrai si au moins une fiche de la lane est connue. */
  sheet: boolean
}

/**
 * Setup de la lane. Avec deux fiches (ADC et support), la première qui s'écarte du choix par défaut
 * l'emporte : c'est elle qui a quelque chose à dire sur cette lane.
 */
export function planBase(guide: Guide, sheets: readonly Matchup[]): PlanBase {
  const pick = <T>(fallback: T, read: (s: Matchup) => T): Based<T> => {
    const same = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)
    const sheet = sheets.find((s) => !same(read(s), fallback))
    return sheet ? { value: read(sheet), lane: sheet.enemy } : { value: fallback }
  }
  return {
    runes: pick(guide.runePages[0]!.id, (s) => s.setup.runes),
    build: pick(guide.builds[0]!.id, (s) => s.setup.build),
    start: pick(guide.starts[0]!.id, (s) => s.setup.start),
    summoners: pick(guide.summoners.default, (s) => s.setup.summoners),
    sheet: sheets.length > 0,
  }
}

// ───────────────────────────── plan ────────────────────────────────────────

/** Pourquoi une ligne du plan est ce qu'elle est. */
export interface Why {
  rule: BuildRule
  /** Champions adverses en cause (vide pour une situation cochée à la main ou la tournure de la partie). */
  enemies: string[]
  /** Vrai si la règle confirme ce qui était déjà prévu. */
  kept: boolean
}

export interface PlannedItem {
  name: string
  why: Why[]
}

export interface Plan {
  runes: { page: RunePage; lane?: string; why: Why[] }
  build: { value: Build; lane?: string; why: Why[] }
  start: { value: StartOption; lane?: string; why: Why[] }
  summoners: { value: [SummonerKey, SummonerKey]; lane?: string; why: Why[] }
  boots: PlannedItem
  /** Objets dans l'ordre d'achat, bottes à part. */
  items: PlannedItem[]
  /** Objets conseillés qui n'ont pas trouvé de place : si la partie dure. */
  later: PlannedItem[]
  /** Conseils qui ne changent aucun objet. */
  tips: Why[]
  /** Situations actives pour lesquelles aucune règle n'existe. */
  silent: Situation[]
}

export interface PlanInput {
  guide: Guide
  otp: Otp | null
  base: PlanBase
  enemies: readonly string[]
  /** Situations actives : reconnues, cochées à la main, ou tournure de la partie. */
  active: ReadonlySet<Situation>
  detected: ReadonlyMap<Situation, Detection>
}

/** Objets du plan, bottes à part : la quête de botlane libère l'emplacement des bottes, donc un sixième objet. */
export const PLAN_ITEMS: Record<MyRole, number> = { mid: 5, adc: 6 }

const conflicts = (a: string, b: string): boolean => a !== b && EXCLUSIVE_ITEMS.some((group) => group.includes(a) && group.includes(b))

/** Liste d'achat : des objets fixés à une place par une règle, les autres coulent autour dans l'ordre du guide. */
class Order {
  private readonly pins = new Map<number, PlannedItem>()
  private free: PlannedItem[]
  private readonly size: number
  /** Objets conseillés qui n'ont pas trouvé de place. */
  readonly later: PlannedItem[] = []

  constructor(names: readonly string[], size: number) {
    this.free = names.map((name) => ({ name, why: [] }))
    this.size = size
  }

  list(): PlannedItem[] {
    const free = [...this.free]
    return Array.from({ length: this.size }, (_, i) => this.pins.get(i) ?? free.shift()).filter((i) => i !== undefined)
  }

  apply(rule: BuildRule, why: Why): void {
    const name = rule.item!
    const pinned = [...this.pins.values()]
    // Déjà placé, ou interdit avec un objet déjà placé : celui-ci répond aussi à cette situation.
    const same = pinned.find((i) => i.name === name) ?? pinned.find((i) => conflicts(i.name, name))
    if (same) {
      same.why.push({ ...why, kept: same.why[0]!.kept })
      return
    }
    let target = rule.at! - 1
    while (this.pins.has(target)) target++
    const current = this.list().findIndex((i) => i.name === name)
    if (target >= this.size) {
      // Plus de place : l'objet reste où le build le mettait, sinon il attend la fin de partie.
      if (current < 0) this.later.push({ name, why: [why] })
      return
    }
    this.free = this.free.filter((i) => i.name !== name && i.name !== rule.instead && !conflicts(i.name, name))
    this.pins.set(target, { name, why: [{ ...why, kept: current === target }] })
  }
}

/** Construit le plan complet. Suppose un guide valide (ids vérifiés par `scripts/validate.ts`). */
export function planBuild({ guide, otp, base, enemies, active, detected }: PlanInput): Plan {
  const rules = (otp?.rules ?? []).flatMap((rule) => {
    const holders = rule.enemies ? enemies.filter((e) => rule.enemies!.includes(e)) : (detected.get(rule.when!)?.enemies ?? [])
    const on = rule.enemies ? holders.length > 0 : active.has(rule.when!)
    return on ? [{ rule, why: { rule, enemies: holders, kept: false } satisfies Why }] : []
  })

  // 1. Le plan (build, puis runes) : la première règle l'emporte, et le reste dépend du build choisi.
  const planRule = rules.find(({ rule }) => rule.build)
  const buildId = planRule?.rule.build ?? base.build.value
  const fits = (rule: BuildRule) => !rule.builds || rule.builds.includes(buildId)
  const runesRule = planRule?.rule.runes ? planRule : rules.find(({ rule }) => rule.runes && !rule.build && fits(rule))
  const runesId = runesRule?.rule.runes ?? base.runes.value
  const startRule = base.sheet ? undefined : planRule?.rule.start ? planRule : rules.find(({ rule }) => rule.start && !rule.build && fits(rule))
  const startId = startRule?.rule.start ?? base.start.value

  const build = guide.builds.find((b) => b.id === buildId) ?? guide.builds[0]!
  const page = guide.runePages.find((p) => p.id === runesId) ?? guide.runePages[0]!
  const start = guide.starts.find((s) => s.id === startId) ?? guide.starts[0]!
  const kept = (entry: { why: Why } | undefined, same: boolean): Why[] => (entry ? [{ ...entry.why, kept: same }] : [])

  // 2. Le reste, dans l'ordre des règles.
  const order = new Order([...build.core, ...build.next], PLAN_ITEMS[guide.role])
  const boots: PlannedItem = { name: build.boots, why: [] }
  const summoners: Plan['summoners'] = { value: [...base.summoners.value], why: [], ...(base.summoners.lane && { lane: base.summoners.lane }) }
  const tips: Why[] = []
  for (const { rule, why } of rules) {
    if (rule.build || !fits(rule)) continue
    if (rule.item) order.apply(rule, why)
    else if (rule.boots) {
      if (boots.why.length === 0) {
        boots.why.push({ ...why, kept: boots.name === rule.boots })
        boots.name = rule.boots
      } else if (boots.name === rule.boots) boots.why.push({ ...why, kept: boots.why[0]!.kept })
    } else if (rule.summoner) {
      // Le choix de la fiche passe devant : il répond à la lane.
      if (summoners.lane || summoners.why.length > 0) continue
      summoners.why.push({ ...why, kept: summoners.value[1] === rule.summoner })
      summoners.value = [summoners.value[0], rule.summoner]
    } else if (!rule.runes && !rule.start) tips.push(why)
  }

  const covered = new Set((otp?.rules ?? []).filter((r) => r.when && (r.build || fits(r))).map((r) => r.when))
  return {
    runes: { page, why: kept(runesRule, page.id === base.runes.value), ...(!runesRule && base.runes.lane && { lane: base.runes.lane }) },
    build: { value: build, why: kept(planRule, build.id === base.build.value), ...(!planRule && base.build.lane && { lane: base.build.lane }) },
    start: { value: start, why: kept(startRule, start.id === base.start.value), ...(!startRule && base.start.lane && { lane: base.start.lane }) },
    summoners,
    boots,
    items: order.list(),
    later: order.later,
    tips,
    silent: [...active].filter((s) => !covered.has(s)),
  }
}
