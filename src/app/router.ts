/** Routage par hash : état courant, navigation, liens et restauration du défilement. */
import { useSyncExternalStore } from 'react'
import { href, parseRoute, toPath, transitionKind } from '../lib/routes.ts'
import type { Route } from '../lib/routes.ts'
import { heroTransition } from './motion.ts'

let currentHash = typeof location === 'undefined' ? '' : location.hash
let currentRoute: Route = parseRoute(currentHash)
const listeners = new Set<() => void>()

/** Hash réellement dans la barre d'adresse : en avance sur `currentHash` le temps d'une transition de vue. */
let liveHash = currentHash
/** Position de défilement par URL, pour la retrouver en revenant en arrière. */
const positions = new Map<string, number>()
/** Vrai quand la prochaine navigation vient d'un lien ou de `navigate` (pas du bouton retour). */
let forward = false
/** Dernier lien interne cliqué : son portrait, s'il en a un, voyage vers la page suivante. */
let clicked: Element | null = null
/** Défilement à appliquer une fois la nouvelle page rendue. */
let pendingScroll: number | null = null
/** Nombre de navigations faites dans l'app : sert à savoir si « retour » reste dans l'app. */
let depth = 0

/** Rend la nouvelle route, dans une transition de vue quand le navigateur sait en faire. */
function commit(hash: string, scroll: number, kind: string, hero: HTMLElement | null): void {
  heroTransition(
    kind,
    () => {
      currentHash = hash
      currentRoute = parseRoute(hash)
      pendingScroll = scroll
      for (const l of listeners) l()
    },
    hero,
  )
}

if (typeof window !== 'undefined') {
  try {
    history.scrollRestoration = 'manual'
  } catch {
    // navigateur ancien : on garde le comportement par défaut
  }
  window.addEventListener('hashchange', () => {
    positions.set(liveHash, window.scrollY)
    const from = parseRoute(liveHash)
    liveHash = location.hash
    const isForward = forward
    forward = false
    depth = isForward ? depth + 1 : Math.max(0, depth - 1)
    // Vers l'avant : le portrait du lien cliqué. Retour : le portrait principal de la page quittée.
    const hero = isForward ? (clicked?.querySelector<HTMLElement>('[data-hero]') ?? null) : document.querySelector<HTMLElement>('[data-hero-main]')
    clicked = null
    commit(liveHash, isForward ? 0 : (positions.get(liveHash) ?? 0), transitionKind(from, parseRoute(liveHash), isForward), hero)
  })
  // Un clic sur un lien interne est une navigation « vers l'avant ».
  document.addEventListener(
    'click',
    (e) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="#/"]')
      if (link && !e.defaultPrevented && link.getAttribute('href') !== location.hash) {
        forward = true
        clicked = link
      }
    },
    true,
  )
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useRoute = (): Route => useSyncExternalStore(subscribe, () => currentRoute, () => currentRoute)

/** À appeler après le rendu d'une nouvelle route : applique le défilement prévu. */
export function consumeScroll(): number | null {
  const y = pendingScroll
  pendingScroll = null
  return y
}

export function navigate(to: Route, options: { replace?: boolean } = {}): void {
  const target = href(to)
  if (target === location.hash) return
  if (options.replace) {
    // `replace` ne déclenche pas hashchange : on rend la nouvelle route à la main.
    const from = parseRoute(liveHash)
    history.replaceState(null, '', target)
    liveHash = location.hash
    commit(liveHash, 0, transitionKind(from, to, false), document.querySelector<HTMLElement>('[data-hero-main]'))
    return
  }
  forward = true
  clicked = null
  location.hash = toPath(to)
}

/** Garde l'état d'une page dans l'adresse, sans naviguer : ni transition, ni défilement, ni nouvelle étape de l'historique. */
export function keepInUrl(to: Route): void {
  const target = href(to)
  if (target === location.hash) return
  history.replaceState(history.state, '', target)
  liveHash = currentHash = location.hash
}

/** Revient à la page précédente si elle est dans l'app, sinon va vers `fallback`. */
export function goBack(fallback: Route): void {
  if (depth > 0) history.back()
  else navigate(fallback, { replace: true })
}
