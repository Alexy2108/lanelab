/**
 * Accès au contenu généré par `scripts/build-data.ts`.
 * L'index est chargé avec l'app ; les lots (un par champion, plus Apprendre) le sont à la demande.
 */
import { useEffect, useReducer } from 'react'
import { EMPTY_INDEX, IMAGE_EXT } from '../data/app-types.ts'
import type { AppIndex, ChampionBundle, ImageKind, LearnBundle, SheetRef } from '../data/app-types.ts'
import { MY_CHAMPIONS } from '../data/constants.ts'
import type { ChampionEntry, EnemyRole, Item, MyRole, Source, Summoner, SummonerKey } from '../data/schema.ts'
import type { Route } from '../lib/routes.ts'
import { FALLBACK_NAMES } from '../lib/summoners.ts'

const indexModules = import.meta.glob<AppIndex>('../generated/index.json', { eager: true, import: 'default' })
const bundleLoaders = import.meta.glob<ChampionBundle>('../generated/champions/*.json', { import: 'default' })
const learnLoaders = import.meta.glob<LearnBundle>('../generated/learn.json', { import: 'default' })

/** Index du contenu. Vide (mais valide) si les données n'ont pas été générées. */
export const INDEX: AppIndex = Object.values(indexModules)[0] ?? EMPTY_INDEX

export const MINE: { id: string; role: MyRole }[] = INDEX.mine.length > 0 ? INDEX.mine : MY_CHAMPIONS
export const isMine = (id: string): boolean => MINE.some((c) => c.id === id)
export const roleOf = (id: string): MyRole | undefined => MINE.find((c) => c.id === id)?.role

// ───────────────────────────── recherches par clé ──────────────────────────

const champions = new Map<string, ChampionEntry>(INDEX.champions.map((c) => [c.id, c]))
export const championName = (id: string): string => champions.get(id)?.name ?? id
export const knownChampion = (id: string): boolean => champions.has(id) || isMine(id)

/** Même normalisation que le validateur : casse, accents et apostrophes typographiques ignorés. */
const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const items = new Map<string, Item>(INDEX.items.map((i) => [norm(i.name), i]))
export const findItem = (name: string): Item | undefined => items.get(norm(name))

const runes = new Map<string, number>()
for (const tree of INDEX.runes?.trees ?? []) {
  runes.set(norm(tree.name), tree.id)
  for (const slot of tree.slots) for (const rune of slot) if (!runes.has(norm(rune.name))) runes.set(norm(rune.name), rune.id)
}
export const findRuneId = (name: string): number | undefined => runes.get(norm(name))

const summoners = new Map<SummonerKey, Summoner>(INDEX.summoners.map((s) => [s.key, s]))
export const summonerName = (key: SummonerKey): string => summoners.get(key)?.name ?? FALLBACK_NAMES[key]

const sources = new Map<string, Source>(INDEX.sources.map((s) => [s.id, s]))
export const findSource = (id: string): Source | undefined => sources.get(id)

const sheetIndex = new Map<string, SheetRef>(INDEX.sheets.map((s) => [`${s.me}/${s.role}/${s.enemy}`, s]))
export const findSheetRef = (me: string, role: EnemyRole, enemy: string): SheetRef | undefined => sheetIndex.get(`${me}/${role}/${enemy}`)
export const hasGuide = (id: string): boolean => INDEX.guides.some((g) => g.id === id)

// ───────────────────────────── images ──────────────────────────────────────

const images: Record<ImageKind, Set<string>> = {
  champions: new Set<string>(INDEX.images.champions),
  items: new Set<string>(INDEX.images.items.map(String)),
  runes: new Set<string>(INDEX.images.runes.map(String)),
  summoners: new Set<string>(INDEX.images.summoners),
}

/** Vrai si ce build contient des images de ce type (sinon l'app n'affiche que du texte). */
export const hasImages = (kind: ImageKind): boolean => images[kind].size > 0

/** URL d'une image si elle existe dans ce build, sinon null (on n'essaie jamais une image absente). */
export function imageUrl(kind: ImageKind, id: string | number | undefined): string | null {
  if (id === undefined || !images[kind].has(String(id))) return null
  return `${import.meta.env.BASE_URL}img/${kind}/${id}${IMAGE_EXT}`
}

/**
 * URL de l'icône d'un sort (`key` : P, Q, W, E ou R) si le kit dit qu'elle existe, sinon null.
 * La version Data Dragon est dans l'adresse : après une synchro, le cache du service worker
 * (premier arrivé, premier servi) prend la nouvelle icône au lieu de garder l'ancienne.
 */
export function spellIconUrl(kit: { id: string; icons?: string } | undefined, key: string): string | null {
  if (!kit?.icons || key.length !== 1 || !kit.icons.includes(key)) return null
  return `${import.meta.env.BASE_URL}img/spells/${kit.id}-${key}${IMAGE_EXT}${INDEX.ddragon ? `?v=${INDEX.ddragon}` : ''}`
}

// ───────────────────────────── lots chargés à la demande ───────────────────

interface Resource<T> {
  status: 'pending' | 'ready' | 'error'
  value?: T
  promise: Promise<void>
}
const resources = new Map<string, Resource<unknown>>()

function resource<T>(key: string, load: () => Promise<T>): Resource<T> {
  let res = resources.get(key) as Resource<T> | undefined
  if (!res) {
    const created: Resource<T> = { status: 'pending', promise: Promise.resolve() }
    created.promise = load().then(
      (value) => {
        created.status = 'ready'
        created.value = value
      },
      () => {
        created.status = 'error'
        // Un échec (ex. hors ligne avant la mise en cache) doit pouvoir être retenté.
        resources.delete(key)
      },
    )
    resources.set(key, created)
    res = created
  }
  return res
}

export interface Loaded<T> {
  data: T | undefined
  loading: boolean
  error: boolean
}

function useResource<T>(res: Resource<T>): Loaded<T> {
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (res.status !== 'pending') return
    let alive = true
    void res.promise.then(() => {
      if (alive) rerender()
    })
    return () => {
      alive = false
    }
  }, [res])
  return { data: res.value, loading: res.status === 'pending', error: res.status === 'error' }
}

const emptyBundle = (id: string): ChampionBundle => ({ schema: 1, id, role: roleOf(id) ?? 'mid', guide: null, otp: null, sheets: [], stats: null, kits: {}, refs: [] })
const EMPTY_LEARN: LearnBundle = { schema: 1, lessons: [], draft: null, postgame: null, refs: [] }

function bundleResource(id: string): Resource<ChampionBundle> {
  const loader = bundleLoaders[`../generated/champions/${id}.json`]
  return resource(`bundle:${id}`, () => (loader ? loader() : Promise.resolve(emptyBundle(id))))
}
/** Lot déjà chargé, sinon undefined : pour ce qui s'affiche avec le contenu sans devoir l'attendre. */
export const peekBundle = (id: string): ChampionBundle | undefined => resources.get(`bundle:${id}`)?.value as ChampionBundle | undefined
export const peekLearn = (): LearnBundle | undefined => resources.get('learn')?.value as LearnBundle | undefined
function learnResource(): Resource<LearnBundle> {
  const loader = Object.values(learnLoaders)[0]
  return resource('learn', () => (loader ? loader() : Promise.resolve(EMPTY_LEARN)))
}

/** Commence à charger le lot d'un de mes champions, pour que sa page s'affiche d'un coup. */
export function preloadBundle(id: string): void {
  if (isMine(id)) bundleResource(id)
}
/** Idem pour la section Apprendre (leçons, draft, après-game). */
export function preloadLearn(): void {
  learnResource()
}

/** Commence à charger ce qu'une page affichera, dès que le doigt se pose sur son lien. */
export function preloadRoute(route: Route): void {
  if (route.name === 'sheet' || route.name === 'bot') preloadBundle(route.me)
  else if (route.name === 'build') {
    preloadBundle(route.me)
    preloadLearn()
  }
  else if (route.name === 'game' && route.me) preloadBundle(route.me)
  else if (route.name === 'champion') preloadBundle(route.id)
  else if (route.name === 'learn' || route.name === 'lesson' || route.name === 'draft' || route.name === 'postgame') preloadLearn()
}

/** Lot d'un de mes champions (fiches, guide, stats, kits). */
export const useBundle = (id: string): Loaded<ChampionBundle> => useResource(bundleResource(id))
/** Leçons, aide à la draft et checklist d'après-game. */
export const useLearn = (): Loaded<LearnBundle> => useResource(learnResource())

/** Plusieurs lots à la fois (quiz, suivi). `data` n'est défini que lorsque tous sont chargés. */
export function useBundles(ids: readonly string[]): Loaded<ChampionBundle[]> {
  const list = ids.map(bundleResource)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const key = ids.join(',')
  useEffect(() => {
    let alive = true
    for (const res of list) if (res.status === 'pending') void res.promise.then(() => alive && rerender())
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const loading = list.some((r) => r.status === 'pending')
  const error = list.some((r) => r.status === 'error')
  return { data: loading || error ? undefined : list.map((r) => r.value!), loading, error }
}
