/** Routage par hash : état courant, navigation, liens et restauration du défilement. */
import { useSyncExternalStore } from 'react'
import { href, parseRoute, toPath } from '../lib/routes.ts'
import type { Route } from '../lib/routes.ts'

let currentHash = typeof location === 'undefined' ? '' : location.hash
let currentRoute: Route = parseRoute(currentHash)
const listeners = new Set<() => void>()

/** Position de défilement par URL, pour la retrouver en revenant en arrière. */
const positions = new Map<string, number>()
/** Vrai quand la prochaine navigation vient d'un lien ou de `navigate` (pas du bouton retour). */
let forward = false
/** Défilement à appliquer une fois la nouvelle page rendue. */
let pendingScroll: number | null = null
/** Nombre de navigations faites dans l'app : sert à savoir si « retour » reste dans l'app. */
let depth = 0

if (typeof window !== 'undefined') {
  try {
    history.scrollRestoration = 'manual'
  } catch {
    // navigateur ancien : on garde le comportement par défaut
  }
  window.addEventListener('hashchange', () => {
    positions.set(currentHash, window.scrollY)
    currentHash = location.hash
    currentRoute = parseRoute(currentHash)
    pendingScroll = forward ? 0 : (positions.get(currentHash) ?? 0)
    depth = forward ? depth + 1 : Math.max(0, depth - 1)
    forward = false
    for (const l of listeners) l()
  })
  // Un clic sur un lien interne est une navigation « vers l'avant ».
  document.addEventListener(
    'click',
    (e) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="#/"]')
      if (link && !e.defaultPrevented && link.getAttribute('href') !== location.hash) forward = true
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
    // `replace` ne déclenche pas hashchange : on notifie à la main.
    history.replaceState(null, '', target)
    currentHash = location.hash
    currentRoute = parseRoute(currentHash)
    pendingScroll = 0
    for (const l of listeners) l()
    return
  }
  forward = true
  location.hash = toPath(to)
}

/** Revient à la page précédente si elle est dans l'app, sinon va vers `fallback`. */
export function goBack(fallback: Route): void {
  if (depth > 0) history.back()
  else navigate(fallback, { replace: true })
}
