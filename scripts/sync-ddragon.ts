/**
 * Régénère `data/game/*` et télécharge les images depuis Data Dragon (Riot).
 *
 *   node scripts/sync-ddragon.ts                 données + images
 *   node scripts/sync-ddragon.ts --data-only     seulement data/game/*
 *   node scripts/sync-ddragon.ts --icons-only    seulement public/img/*
 *   node scripts/sync-ddragon.ts --version=16.24.1   forcer une version
 *   node scripts/sync-ddragon.ts --force         retélécharger les images déjà présentes (même version)
 *   node scripts/sync-ddragon.ts --strict        code de sortie 1 au moindre échec
 *   node scripts/sync-ddragon.ts --convert       sans réseau : convertit les PNG de public/img en WebP
 *
 * Résilient par construction : chaque requête est retentée, une donnée existante n'est
 * jamais remplacée par une réponse absente ou invalide, et sans réseau le script
 * sort en 0 avec un avertissement (le déploiement continue avec les données du dépôt).
 *
 * Images : chaque PNG téléchargé est aussitôt converti en WebP réduit (`images.ts`) ; seul le
 * WebP est écrit. Après une passe, tout fichier de `public/img/<type>/` qui n'est pas l'icône
 * d'un id actuel (ancien `.png`, objet retiré du jeu) est supprimé. `public/img/versions.json`
 * retient la version Data Dragon de chaque type d'icônes : quand elle change, toutes les icônes
 * de ce type sont retéléchargées (une icône de champion peut changer d'un patch à l'autre).
 *
 * Icônes de sorts (`public/img/spells/<Champion>-<P|Q|W|E|R>.webp`) : passif et sorts de chaque
 * champion. Elles ne sont ni précachées ni listées dans l'index (le service worker les garde à la
 * demande) ; l'app affiche la touche quand une icône manque.
 *
 * `pools.json` ne vient pas de Data Dragon : il n'est jamais touché ici.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ZodType } from 'zod'
import { ChampionList, ItemList, Kit, RuneList, SummonerList } from '../src/data/schema.ts'
import {
  DEFAULT_SHARDS, latestVersion, runeIcons, spellIcons, SUMMONER_IDS, toChampionList, toItemList, toKit,
  toRuneList, toSummonerList, urls,
} from './ddragon.ts'
import type { DdChampionDetail, DdChampionFile, DdChampionSummary, DdItemFile, DdRuneTree, DdSummonerFile } from './ddragon.ts'
import { ICON_VERSIONS_FILE, iconsToFetch, imageFileName, staleImages, toWebp } from './images.ts'
import type { IconKind } from './images.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GAME = join(ROOT, 'data', 'game')
const IMG = join(ROOT, 'public', 'img')

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(`--${name}`)
const strict = flag('strict')
const force = flag('force')
const doData = !flag('icons-only')
const doIcons = !flag('data-only')
const pinned = args.find((a) => a.startsWith('--version='))?.slice('--version='.length)

let failures = 0
const warn = (message: string) => {
  failures++
  console.warn(`[sync] ⚠︎ ${message}`)
}
const info = (message: string) => console.log(`[sync] ${message}`)

// ───────────────────────────── réseau (volontairement mince) ───────────────

const RETRIES = 3
const TIMEOUT_MS = 20_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function request(url: string): Promise<Response> {
  let last: unknown
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (res.ok) return res
      last = new Error(`HTTP ${res.status}`)
      // Une 4xx (hors 429) ne se corrige pas en réessayant.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) break
    } catch (e) {
      last = e
    }
    if (attempt < RETRIES) await sleep(400 * 2 ** (attempt - 1))
  }
  throw new Error(`${url} : ${last instanceof Error ? last.message : String(last)}`)
}

const fetchJson = async <T>(url: string): Promise<T> => (await (await request(url)).json()) as T

/** Exécute `task` sur chaque élément avec au plus `limit` requêtes en parallèle. */
async function pool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) await task(items[next++]!)
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

// ───────────────────────────── disque ──────────────────────────────────────

function writeFileAtomic(file: string, data: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

/** Valide puis écrit. Une sortie invalide ne remplace jamais le fichier existant. */
function save<T>(schema: ZodType<T>, file: string, value: unknown): boolean {
  const res = schema.safeParse(value)
  if (!res.success) {
    const issue = res.error.issues[0]
    warn(`${file.slice(ROOT.length + 1)} non mis à jour, sortie invalide (${issue?.path.join('.')} : ${issue?.message})`)
    return false
  }
  const text = `${JSON.stringify(value, null, 2)}\n`
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return false
  writeFileAtomic(file, text)
  return true
}

function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return undefined
  }
}

const hasImage = (file: string) => existsSync(file) && statSync(file).size > 0
const VERSIONS = join(IMG, ICON_VERSIONS_FILE)

const listDir = (dir: string): string[] => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

/**
 * Télécharge les icônes d'un type (les manquantes, ou toutes si la version Data Dragon a changé),
 * les convertit en WebP, puis supprime de `public/img/<kind>/` tout ce qui n'est pas l'icône
 * d'un id de `jobs`. Une image qui ne se télécharge pas ou ne se convertit pas n'écrit rien :
 * l'ancienne reste en place, sinon l'app affiche l'avatar ou le texte de secours.
 */
async function downloadAll(
  kind: IconKind,
  jobs: { url: string; id: string | number }[],
  label: string,
  version: string,
  /** Faux si la liste est incomplète (source illisible) : rien n'est supprimé, la version n'est pas retenue. */
  complete = true,
): Promise<void> {
  const dir = join(IMG, kind)
  const fileOf = (id: string | number) => join(dir, imageFileName(id))
  const versions = readJson<Partial<Record<IconKind, string>>>(VERSIONS) ?? {}
  const stored = versions[kind]
  const { todo, refresh } = iconsToFetch(jobs, { present: (id) => hasImage(fileOf(id)), stored, version, force })
  if (refresh && !force && jobs.length > 0) info(`${label} : version ${stored ?? 'inconnue'} → ${version}, toutes les icônes sont retéléchargées`)
  let ok = 0
  let failed = 0
  await pool(todo, 12, async ({ url, id }) => {
    try {
      const bytes = new Uint8Array(await (await request(url)).arrayBuffer())
      if (bytes.length === 0) throw new Error('réponse vide')
      writeFileAtomic(fileOf(id), await toWebp(bytes, kind))
      ok++
    } catch {
      failed++
    }
  })
  if (failed) warn(`${label} : ${failed} image(s) non téléchargée(s) ou illisible(s) sur ${todo.length}`)
  // La version n'est retenue qu'après une passe complète : sinon la prochaine synchro recommence.
  else if (complete && jobs.length > 0 && stored !== version) writeFileAtomic(VERSIONS, `${JSON.stringify({ ...versions, [kind]: version }, null, 2)}\n`)
  // Sans liste d'ids complète (fichier de données illisible), on ne supprime rien.
  const files = listDir(dir).filter((f) => statSync(join(dir, f)).isFile())
  const stale = complete && jobs.length > 0 ? staleImages(files, jobs.map((j) => j.id)) : []
  for (const name of stale) rmSync(join(dir, name), { force: true })
  info(`${label} : ${ok} téléchargée(s), ${jobs.length - todo.length} déjà là${stale.length ? `, ${stale.length} fichier(s) périmé(s) supprimé(s)` : ''}`)
}

const IMAGE_KINDS: IconKind[] = ['champions', 'items', 'runes', 'summoners', 'spells']

/**
 * `--convert` : convertit en WebP les PNG déjà présents dans `public/img/` (par le même chemin
 * qu'un téléchargement), puis supprime chaque PNG converti. Aucun accès réseau.
 */
async function convertLocal(): Promise<void> {
  for (const kind of IMAGE_KINDS) {
    const dir = join(IMG, kind)
    const pngs = listDir(dir).filter((f) => f.endsWith('.png'))
    let ok = 0
    let failed = 0
    await pool(pngs, 8, async (name) => {
      const source = join(dir, name)
      try {
        writeFileAtomic(join(dir, imageFileName(name.slice(0, -'.png'.length))), await toWebp(readFileSync(source), kind))
        rmSync(source)
        ok++
      } catch (e) {
        failed++
        console.warn(`[sync]   ${kind}/${name} : ${(e as Error).message}`)
      }
    })
    if (failed) warn(`${kind} : ${failed} PNG non converti(s), laissé(s) en place`)
    info(`${kind} : ${ok} PNG converti(s) en WebP`)
  }
}

// ───────────────────────────── étapes ──────────────────────────────────────

/** Détails des champions lus pendant `syncData` : les icônes de sorts en ont besoin (noms de fichiers). */
const details = new Map<string, DdChampionDetail>()

async function syncData(version: string): Promise<void> {
  // Champions
  let championIds: string[] = []
  try {
    const file = await fetchJson<DdChampionFile<DdChampionSummary>>(urls.champions(version))
    const list = toChampionList(version, file)
    championIds = list.champions.map((c) => c.id)
    save(ChampionList, join(GAME, 'champions.json'), list)
    info(`champions : ${list.champions.length}`)
  } catch (e) {
    warn(`champions non mis à jour (${(e as Error).message})`)
    championIds = readJson<{ champions: { id: string }[] }>(join(GAME, 'champions.json'))?.champions.map((c) => c.id) ?? []
  }

  // Kits : une requête par champion
  let kits = 0
  let kitFailures = 0
  await pool(championIds, 8, async (id) => {
    try {
      const file = await fetchJson<DdChampionFile<DdChampionDetail>>(urls.champion(version, id))
      const detail = file.data[id]
      if (!detail) throw new Error('champion absent de la réponse')
      details.set(id, detail)
      save(Kit, join(GAME, 'kits', `${id}.json`), toKit(detail))
      kits++
    } catch {
      kitFailures++
    }
  })
  if (kitFailures) warn(`kits : ${kitFailures} champion(s) non mis à jour`)
  info(`kits : ${kits}`)

  // Objets, runes, sorts d'invocateur
  try {
    const list = toItemList(version, await fetchJson<DdItemFile>(urls.items(version)))
    save(ItemList, join(GAME, 'items.json'), list)
    info(`objets : ${list.items.length}`)
  } catch (e) {
    warn(`objets non mis à jour (${(e as Error).message})`)
  }
  try {
    const runesFile = join(GAME, 'runes.json')
    // Les fragments de stats ne sont pas dans Data Dragon : on garde ceux du fichier existant.
    const shards = readJson<{ shards?: string[][] }>(runesFile)?.shards ?? DEFAULT_SHARDS
    const list = toRuneList(version, await fetchJson<DdRuneTree[]>(urls.runes(version)), shards)
    save(RuneList, runesFile, list)
    info(`runes : ${list.trees.length} arbres`)
  } catch (e) {
    warn(`runes non mises à jour (${(e as Error).message})`)
  }
  try {
    const list = toSummonerList(version, await fetchJson<DdSummonerFile>(urls.summoners(version)))
    save(SummonerList, join(GAME, 'summoners.json'), list)
    info(`sorts d'invocateur : ${list.summoners.length}`)
  } catch (e) {
    warn(`sorts d'invocateur non mis à jour (${(e as Error).message})`)
  }
}

async function syncIcons(version: string): Promise<void> {
  const champions = readJson<{ champions: { id: string }[] }>(join(GAME, 'champions.json'))?.champions ?? []
  await downloadAll(
    'champions',
    champions.map((c) => ({ url: urls.championImage(version, c.id), id: c.id })),
    'icônes de champions',
    version,
  )
  await downloadAll(
    'summoners',
    Object.entries(SUMMONER_IDS).map(([id, key]) => ({ url: urls.summonerImage(version, id), id: key })),
    "icônes de sorts d'invocateur",
    version,
  )
  const items = readJson<{ items: { id: number }[] }>(join(GAME, 'items.json'))?.items ?? []
  await downloadAll(
    'items',
    items.map((i) => ({ url: urls.itemImage(version, i.id), id: i.id })),
    "icônes d'objets",
    version,
  )
  try {
    const trees = await fetchJson<DdRuneTree[]>(urls.runes(version))
    await downloadAll(
      'runes',
      runeIcons(trees).map((r) => ({ url: urls.runeImage(r.icon), id: r.id })),
      'icônes de runes',
      version,
    )
  } catch (e) {
    warn(`icônes de runes non téléchargées (${(e as Error).message})`)
  }
  await syncSpellIcons(version, champions.map((c) => c.id))
}

/**
 * Icônes des sorts et passifs de chaque champion (`public/img/spells/<Champion>-<touche>.webp`).
 * Les noms de fichiers viennent du détail de chaque champion : déjà lu par `syncData`, sinon
 * (`--icons-only`) relu ici. Un champion illisible n'a pas d'icônes de sorts : l'app montre la touche.
 */
async function syncSpellIcons(version: string, championIds: string[]): Promise<void> {
  const dir = join(IMG, 'spells')
  const present = (id: string) => hasImage(join(dir, imageFileName(id)))
  // Même version et icônes déjà là : inutile de relire le détail du champion.
  const upToDate = !force && readJson<Partial<Record<IconKind, string>>>(VERSIONS)?.spells === version
  const known = (id: string) => upToDate && present(`${id}-Q`)
  let unread = 0
  await pool(
    championIds.filter((id) => !details.has(id) && !known(id)),
    8,
    async (id) => {
      try {
        const detail = (await fetchJson<DdChampionFile<DdChampionDetail>>(urls.champion(version, id))).data[id]
        if (detail) details.set(id, detail)
        else unread++
      } catch {
        unread++
      }
    },
  )
  if (unread) warn(`icônes de sorts : ${unread} champion(s) illisible(s)`)
  const jobs = championIds.flatMap((id) => {
    const detail = details.get(id)
    if (detail) return spellIcons(version, detail)
    // Icônes déjà à jour, sans détail relu : elles restent telles quelles (rien à télécharger).
    return known(id) ? ['P', 'Q', 'W', 'E', 'R'].map((k) => ({ id: `${id}-${k}`, url: '' })).filter((j) => present(j.id)) : []
  })
  // Un champion illisible garde ses icônes déjà présentes : rien n'est supprimé si la liste est incomplète.
  await downloadAll('spells', jobs, 'icônes de sorts', version, unread === 0)
}

async function main(): Promise<void> {
  if (flag('convert')) {
    await convertLocal()
    process.exit(strict && failures > 0 ? 1 : 0)
  }
  let version: string
  try {
    version = pinned ?? latestVersion(await fetchJson<unknown>(urls.versions()))
  } catch (e) {
    console.warn(`[sync] ⚠︎ Data Dragon injoignable, rien n'est modifié (${(e as Error).message})`)
    process.exit(strict ? 1 : 0)
  }
  info(`Data Dragon ${version}`)
  if (doData) await syncData(version)
  if (doIcons) await syncIcons(version)
  if (failures > 0) console.warn(`[sync] terminé avec ${failures} avertissement(s) : les données existantes ont été conservées là où il le fallait`)
  else info('terminé')
  process.exit(strict && failures > 0 ? 1 : 0)
}

main().catch((e: unknown) => {
  // Filet de sécurité : la synchro ne doit jamais bloquer un déploiement.
  console.warn(`[sync] ⚠︎ erreur inattendue : ${e instanceof Error ? e.message : String(e)}`)
  process.exit(strict ? 1 : 0)
})
