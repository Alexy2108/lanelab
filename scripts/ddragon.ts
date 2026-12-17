/**
 * Transformations pures Data Dragon (fr_FR) → fichiers `data/game/*`.
 *
 * Aucun accès réseau ni disque ici : tout est testable avec de petits extraits
 * (voir `ddragon.test.ts`). La partie réseau vit dans `sync-ddragon.ts`.
 */
import type * as S from '../src/data/schema.ts'

export const DDRAGON = 'https://ddragon.leagueoflegends.com'
export const LOCALE = 'fr_FR'

export const urls = {
  versions: () => `${DDRAGON}/api/versions.json`,
  champions: (v: string) => `${DDRAGON}/cdn/${v}/data/${LOCALE}/champion.json`,
  champion: (v: string, id: string) => `${DDRAGON}/cdn/${v}/data/${LOCALE}/champion/${id}.json`,
  items: (v: string) => `${DDRAGON}/cdn/${v}/data/${LOCALE}/item.json`,
  runes: (v: string) => `${DDRAGON}/cdn/${v}/data/${LOCALE}/runesReforged.json`,
  summoners: (v: string) => `${DDRAGON}/cdn/${v}/data/${LOCALE}/summoner.json`,
  championImage: (v: string, id: string) => `${DDRAGON}/cdn/${v}/img/champion/${id}.png`,
  summonerImage: (v: string, id: string) => `${DDRAGON}/cdn/${v}/img/spell/${id}.png`,
  itemImage: (v: string, id: number) => `${DDRAGON}/cdn/${v}/img/item/${id}.png`,
  /** Icônes des sorts et du passif d'un champion : nom de fichier donné par le détail du champion. */
  spellImage: (v: string, file: string) => `${DDRAGON}/cdn/${v}/img/spell/${file}`,
  passiveImage: (v: string, file: string) => `${DDRAGON}/cdn/${v}/img/passive/${file}`,
  /** Les icônes de runes ne sont pas versionnées. */
  runeImage: (iconPath: string) => `${DDRAGON}/cdn/img/${iconPath}`,
}

// ───────────────────────────── formes Data Dragon (partielles) ─────────────

export interface DdChampionSummary {
  id: string
  key?: string
  name: string
  title?: string
  tags?: string[]
  partype?: string
  stats?: { attackrange?: number; movespeed?: number }
}
export interface DdImage {
  full?: string
}
export interface DdSpell {
  id: string
  name: string
  image?: DdImage
  description?: string
  cooldownBurn?: string
  costBurn?: string
  rangeBurn?: string
  maxrank?: number
}
export interface DdChampionDetail extends DdChampionSummary {
  passive?: { name?: string; description?: string; image?: DdImage }
  spells?: DdSpell[]
}
export interface DdChampionFile<T> {
  data: Record<string, T>
}
export interface DdItem {
  name: string
  gold?: { total?: number; purchasable?: boolean }
  tags?: string[]
  maps?: Record<string, boolean>
  into?: string[]
  from?: string[]
  depth?: number
  inStore?: boolean
  requiredChampion?: string
  requiredAlly?: string
}
export interface DdItemFile {
  data: Record<string, DdItem>
}
export interface DdRune {
  id: number
  key: string
  name: string
  icon?: string
}
export interface DdRuneTree extends DdRune {
  slots: { runes: DdRune[] }[]
}
export interface DdSummoner {
  id: string
  name: string
  cooldown?: number[]
  modes?: string[]
}
export interface DdSummonerFile {
  data: Record<string, DdSummoner>
}

// ───────────────────────────── utilitaires ─────────────────────────────────

/** "16.24.1" → "26.24" : le patch joueur vaut la majeure Data Dragon + 10. */
export function patchFromVersion(version: string): string {
  const m = /^(\d+)\.(\d+)/.exec(version)
  if (!m) throw new Error(`version Data Dragon inattendue : "${version}"`)
  return `${Number(m[1]) + 10}.${Number(m[2])}`
}

/** Première version de la liste, qui est la plus récente. */
export function latestVersion(versions: unknown): string {
  if (!Array.isArray(versions) || typeof versions[0] !== 'string' || !/^\d+\.\d+\.\d+/.test(versions[0]))
    throw new Error('versions.json inattendu')
  return versions[0]
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }

/** Retire les balises HTML et normalise les espaces, sans toucher au texte. */
export function stripHtml(html: string | undefined | null): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#39|[a-z]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
}

// ───────────────────────────── champions et kits ───────────────────────────

export function toChampionList(version: string, file: DdChampionFile<DdChampionSummary>): S.ChampionList {
  const champions = Object.values(file.data)
    .map((c) => ({ id: c.id, name: c.name.trim(), tags: c.tags ?? [] }))
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
  return { version, patch: patchFromVersion(version), champions }
}

const SPELL_KEYS = ['Q', 'W', 'E', 'R'] as const

/** Détail d'un champion → fichier `data/game/kits/<Id>.json` (même ordre de clés que les fichiers écrits à la main). */
export function toKit(detail: DdChampionDetail): S.Kit {
  const spells = detail.spells ?? []
  if (spells.length !== 4) throw new Error(`${detail.id} : 4 sorts attendus, ${spells.length} reçus`)
  return {
    id: detail.id,
    name: detail.name.trim(),
    title: detail.title ?? '',
    tags: detail.tags ?? [],
    ...(detail.partype ? { resource: detail.partype } : {}),
    ...(detail.stats?.attackrange !== undefined ? { attackRange: detail.stats.attackrange } : {}),
    ...(detail.stats?.movespeed !== undefined ? { moveSpeed: detail.stats.movespeed } : {}),
    passive: { name: (detail.passive?.name ?? '').trim(), description: stripHtml(detail.passive?.description) },
    spells: spells.map((s, i) => ({
      key: SPELL_KEYS[i]!,
      id: s.id,
      name: s.name.trim(),
      description: stripHtml(s.description),
      cooldown: s.cooldownBurn ?? '',
      ...(s.costBurn !== undefined ? { cost: s.costBurn } : {}),
      ...(s.rangeBurn !== undefined ? { range: s.rangeBurn } : {}),
      maxRank: s.maxrank ?? 5,
    })),
  }
}

// ───────────────────────────── objets ──────────────────────────────────────

const SUMMONERS_RIFT = '11'

/** Classe un objet. Heuristique : Data Dragon n'expose pas la rareté. */
export function itemKind(item: DdItem): S.Item['kind'] {
  const tags = item.tags ?? []
  const total = item.gold?.total ?? 0
  if (tags.includes('Consumable') || tags.includes('Trinket')) return 'consumable'
  if (tags.includes('Boots')) return 'boots'
  const builds = (item.into ?? []).length > 0
  const built = (item.from ?? []).length > 0
  if (!built && total <= 500 && (tags.includes('Lane') || tags.includes('Jungle') || tags.includes('GoldPer'))) return 'starter'
  if (!builds && (built || total >= 2000)) return 'legendary'
  return 'component'
}

/** Garde les objets achetables de la Faille de l'invocateur, sans doublon de nom. */
export function toItemList(version: string, file: DdItemFile): S.ItemList {
  const byName = new Map<string, S.Item>()
  const entries = Object.entries(file.data)
    .map(([id, item]) => ({ id: Number(id), item }))
    .filter(({ id }) => Number.isInteger(id))
    .sort((a, b) => a.id - b.id)
  for (const { id, item } of entries) {
    const name = stripHtml(item.name)
    if (name.length < 2) continue
    if (item.maps?.[SUMMONERS_RIFT] !== true) continue
    if (item.gold?.purchasable === false || item.inStore === false) continue
    if (item.requiredChampion || item.requiredAlly) continue
    const key = name.toLowerCase()
    if (byName.has(key)) continue
    byName.set(key, { id, name, gold: Math.max(0, Math.round(item.gold?.total ?? 0)), kind: itemKind(item) })
  }
  return { version, items: [...byName.values()] }
}

// ───────────────────────────── runes ───────────────────────────────────────

/**
 * Fragments de stats : absents de `runesReforged.json`. Valeurs par défaut utilisées
 * seulement si `data/game/runes.json` n'existe pas encore ; à revoir à chaque patch.
 */
export const DEFAULT_SHARDS: string[][] = [
  ['Force adaptative', "Vitesse d'attaque", 'Accélération de compétence'],
  ['Force adaptative', 'Vitesse de déplacement', 'PV progressifs'],
  ['PV', 'Ténacité et résistance aux ralentissements', 'PV progressifs'],
]

export function toRuneList(version: string, trees: DdRuneTree[], shards: string[][] = DEFAULT_SHARDS): S.RuneList {
  return {
    version,
    trees: trees.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name.trim(),
      slots: t.slots.map((slot) => slot.runes.map((r) => ({ id: r.id, key: r.key, name: stripHtml(r.name) }))),
    })),
    shards,
  }
}

/**
 * Icônes des sorts d'un champion, servies sous `img/spells/<Champion>-<touche>.webp`
 * (`Ahri-P`, `Ahri-Q`… `Ahri-R`). Un sort sans nom d'image n'a simplement pas d'icône.
 */
export function spellIcons(version: string, detail: DdChampionDetail): { id: string; url: string }[] {
  const out: { id: string; url: string }[] = []
  const passive = detail.passive?.image?.full
  if (passive) out.push({ id: `${detail.id}-P`, url: urls.passiveImage(version, passive) })
  ;(detail.spells ?? []).slice(0, SPELL_KEYS.length).forEach((spell, i) => {
    const file = spell.image?.full
    if (file) out.push({ id: `${detail.id}-${SPELL_KEYS[i]!}`, url: urls.spellImage(version, file) })
  })
  return out
}

/** Icônes à télécharger : arbres et runes, par id. */
export function runeIcons(trees: DdRuneTree[]): { id: number; icon: string }[] {
  const out: { id: number; icon: string }[] = []
  for (const t of trees) {
    if (t.icon) out.push({ id: t.id, icon: t.icon })
    for (const slot of t.slots) for (const r of slot.runes) if (r.icon) out.push({ id: r.id, icon: r.icon })
  }
  return out
}

// ───────────────────────────── sorts d'invocateur ──────────────────────────

/** Id Data Dragon → clé Lanelab. */
export const SUMMONER_IDS: Record<string, S.SummonerKey> = {
  SummonerFlash: 'flash',
  SummonerDot: 'ignite',
  SummonerTeleport: 'teleport',
  SummonerBarrier: 'barrier',
  SummonerExhaust: 'exhaust',
  SummonerBoost: 'cleanse',
  SummonerHeal: 'heal',
  SummonerHaste: 'ghost',
  SummonerSmite: 'smite',
}

export function toSummonerList(version: string, file: DdSummonerFile): S.SummonerList {
  const order = Object.keys(SUMMONER_IDS)
  const summoners: S.Summoner[] = []
  for (const s of Object.values(file.data)) {
    const key = SUMMONER_IDS[s.id]
    const cooldown = s.cooldown?.[0]
    if (!key || typeof cooldown !== 'number' || cooldown < 1) continue
    summoners.push({ key, id: s.id, name: s.name.trim(), cooldown: Math.round(cooldown) })
  }
  summoners.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  return { version, summoners }
}
