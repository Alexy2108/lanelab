/**
 * Routes de l'app (routage par hash, pour GitHub Pages).
 * Pur : analyse et construction d'URL, sans toucher à `window`.
 */

export type Route =
  | { name: 'home' }
  | { name: 'sheet'; me: string; enemy: string }
  | { name: 'bot'; me: string; adc?: string; sup?: string }
  | { name: 'game'; me?: string; mid?: string; adc?: string; sup?: string }
  | { name: 'build'; me: string; vs?: readonly string[]; lane?: string; sup?: string }
  | { name: 'champions' }
  | { name: 'champion'; id: string }
  | { name: 'learn' }
  | { name: 'lesson'; id: string }
  | { name: 'draft' }
  | { name: 'postgame' }
  | { name: 'quiz' }
  | { name: 'quizSession'; deck: string }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'notFound'; path: string }

export type TabId = 'matchups' | 'champions' | 'learn' | 'quiz' | 'stats'

const enc = encodeURIComponent
const dec = (s: string): string => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

function query(params: Record<string, string | undefined>): string {
  const parts = Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined && e[1] !== '')
  return parts.length ? `?${parts.map(([k, v]) => `${k}=${enc(v)}`).join('&')}` : ''
}

/** Route → chemin interne ("/m/Katarina/Ahri"). */
export function toPath(route: Route): string {
  switch (route.name) {
    case 'home': return '/'
    case 'sheet': return `/m/${enc(route.me)}/${enc(route.enemy)}`
    case 'bot': return `/bot/${enc(route.me)}${query({ adc: route.adc, sup: route.sup })}`
    case 'game':
      if (!route.me) return '/game'
      if (route.mid) return `/game/m/${enc(route.me)}/${enc(route.mid)}`
      return `/game/bot/${enc(route.me)}${query({ adc: route.adc, sup: route.sup })}`
    case 'build': return `/build/${enc(route.me)}${query({ vs: route.vs?.join(','), lane: route.lane, sup: route.sup })}`
    case 'champions': return '/champions'
    case 'champion': return `/champions/${enc(route.id)}`
    case 'learn': return '/learn'
    case 'lesson': return `/learn/lesson/${enc(route.id)}`
    case 'draft': return '/learn/draft'
    case 'postgame': return '/learn/postgame'
    case 'quiz': return '/quiz'
    case 'quizSession': return `/quiz/session${query({ deck: route.deck })}`
    case 'stats': return '/stats'
    case 'settings': return '/settings'
    case 'notFound': return route.path
  }
}

/** Route → valeur de `href` ("#/m/Katarina/Ahri"). */
export const href = (route: Route): string => `#${toPath(route)}`

/** `location.hash` (ou chemin interne) → route. */
export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/'
  const [pathPart = '/', queryPart = ''] = raw.split('?', 2)
  const params = new URLSearchParams(queryPart)
  const get = (key: string): string | undefined => params.get(key) || undefined
  const seg = pathPart.split('/').filter((s) => s.length > 0).map(dec)
  const [a, b, c, d] = seg
  const n = seg.length
  const opt = <T extends object>(base: T, extra: Record<string, string | undefined>): T => {
    const out = { ...base } as Record<string, unknown>
    for (const [k, v] of Object.entries(extra)) if (v !== undefined) out[k] = v
    return out as T
  }

  if (n === 0) return { name: 'home' }
  if (a === 'm' && n === 3 && b && c) return { name: 'sheet', me: b, enemy: c }
  if (a === 'bot' && n === 2 && b) return opt({ name: 'bot', me: b }, { adc: get('adc'), sup: get('sup') })
  if (a === 'game') {
    if (n === 1) return { name: 'game' }
    if (b === 'm' && n === 4 && c && d) return { name: 'game', me: c, mid: d }
    if (b === 'bot' && n === 3 && c) return opt({ name: 'game', me: c }, { adc: get('adc'), sup: get('sup') })
  }
  if (a === 'build' && n === 2 && b) {
    const vs = get('vs')?.split(',').filter((id) => id.length > 0).slice(0, 5)
    return { ...opt({ name: 'build' as const, me: b }, { lane: get('lane'), sup: get('sup') }), ...(vs?.length ? { vs } : {}) }
  }
  if (a === 'champions') {
    if (n === 1) return { name: 'champions' }
    if (n === 2 && b) return { name: 'champion', id: b }
  }
  if (a === 'learn') {
    if (n === 1) return { name: 'learn' }
    if (b === 'draft' && n === 2) return { name: 'draft' }
    if (b === 'postgame' && n === 2) return { name: 'postgame' }
    if (b === 'lesson' && n === 3 && c) return { name: 'lesson', id: c }
  }
  if (a === 'quiz') {
    if (n === 1) return { name: 'quiz' }
    if (b === 'session' && n === 2) return { name: 'quizSession', deck: get('deck') ?? 'all' }
  }
  if (a === 'stats' && n === 1) return { name: 'stats' }
  if (a === 'settings' && n === 1) return { name: 'settings' }
  return { name: 'notFound', path: pathPart }
}

/** Onglet actif pour une route (null : aucun, ex. réglages ou mode en game). */
export function tabOf(route: Route): TabId | null {
  switch (route.name) {
    case 'home': case 'sheet': case 'bot': case 'build': return 'matchups'
    case 'champions': case 'champion': return 'champions'
    case 'learn': case 'lesson': case 'draft': case 'postgame': return 'learn'
    case 'quiz': case 'quizSession': return 'quiz'
    case 'stats': return 'stats'
    default: return null
  }
}

export type TransitionKind = 'tab-next' | 'tab-prev' | 'forward' | 'back' | 'rise' | 'sink'

const TOP_LEVEL: readonly Route['name'][] = ['home', 'champions', 'learn', 'quiz', 'stats']
const TAB_ORDER: readonly (TabId | null)[] = ['matchups', 'champions', 'learn', 'quiz', 'stats']

/**
 * Type de transition entre deux routes : le mouvement dit où l'on va.
 * Onglets : léger glissement dans le sens de la barre. Détail : la page arrive de la droite et repart
 * par là au retour. Mode en game : il monte par-dessus l'app, puis redescend.
 */
export function transitionKind(from: Route, to: Route, forward: boolean): TransitionKind {
  if (to.name === 'game' && from.name !== 'game') return 'rise'
  if (from.name === 'game' && to.name !== 'game') return 'sink'
  const toTop = TOP_LEVEL.includes(to.name) && (forward || TOP_LEVEL.includes(from.name))
  if (toTop) return TAB_ORDER.indexOf(tabOf(to)) < TAB_ORDER.indexOf(tabOf(from)) ? 'tab-prev' : 'tab-next'
  return forward ? 'forward' : 'back'
}
