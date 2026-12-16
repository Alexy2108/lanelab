/**
 * Régénère `data/game/*` et télécharge les images depuis Data Dragon (Riot).
 *
 *   node scripts/sync-ddragon.ts                 données + images
 *   node scripts/sync-ddragon.ts --data-only     seulement data/game/*
 *   node scripts/sync-ddragon.ts --icons-only    seulement public/img/*
 *   node scripts/sync-ddragon.ts --version=16.24.1   forcer une version
 *   node scripts/sync-ddragon.ts --force         retélécharger les images déjà présentes
 *   node scripts/sync-ddragon.ts --strict        code de sortie 1 au moindre échec
 *
 * Résilient par construction : chaque requête est retentée, une donnée existante n'est
 * jamais remplacée par une réponse absente ou invalide, et sans réseau le script
 * sort en 0 avec un avertissement (le déploiement continue avec les données du dépôt).
 *
 * `pools.json` ne vient pas de Data Dragon : il n'est jamais touché ici.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ZodType } from 'zod'
import { ChampionList, ItemList, Kit, RuneList, SummonerList } from '../src/data/schema.ts'
import {
  DEFAULT_SHARDS, latestVersion, runeIcons, SUMMONER_IDS, toChampionList, toItemList, toKit,
  toRuneList, toSummonerList, urls,
} from './ddragon.ts'
import type { DdChampionDetail, DdChampionFile, DdChampionSummary, DdItemFile, DdRuneTree, DdSummonerFile } from './ddragon.ts'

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

const hasImage = (file: string) => !force && existsSync(file) && statSync(file).size > 0

async function downloadAll(jobs: { url: string; file: string }[], label: string): Promise<void> {
  const todo = jobs.filter((j) => !hasImage(j.file))
  let ok = 0
  let failed = 0
  await pool(todo, 12, async ({ url, file }) => {
    try {
      const bytes = new Uint8Array(await (await request(url)).arrayBuffer())
      if (bytes.length === 0) throw new Error('réponse vide')
      writeFileAtomic(file, bytes)
      ok++
    } catch {
      failed++
    }
  })
  if (failed) warn(`${label} : ${failed} image(s) non téléchargée(s) sur ${todo.length}`)
  info(`${label} : ${ok} téléchargée(s), ${jobs.length - todo.length} déjà là`)
}

// ───────────────────────────── étapes ──────────────────────────────────────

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
    champions.map((c) => ({ url: urls.championImage(version, c.id), file: join(IMG, 'champions', `${c.id}.png`) })),
    'icônes de champions',
  )
  await downloadAll(
    Object.entries(SUMMONER_IDS).map(([id, key]) => ({ url: urls.summonerImage(version, id), file: join(IMG, 'summoners', `${key}.png`) })),
    "icônes de sorts d'invocateur",
  )
  const items = readJson<{ items: { id: number }[] }>(join(GAME, 'items.json'))?.items ?? []
  await downloadAll(
    items.map((i) => ({ url: urls.itemImage(version, i.id), file: join(IMG, 'items', `${i.id}.png`) })),
    "icônes d'objets",
  )
  try {
    const trees = await fetchJson<DdRuneTree[]>(urls.runes(version))
    await downloadAll(
      runeIcons(trees).map((r) => ({ url: urls.runeImage(r.icon), file: join(IMG, 'runes', `${r.id}.png`) })),
      'icônes de runes',
    )
  } catch (e) {
    warn(`icônes de runes non téléchargées (${(e as Error).message})`)
  }
}

async function main(): Promise<void> {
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
