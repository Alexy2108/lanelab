/**
 * Mouvement et retours physiques : préférence « animations réduites », vibrations,
 * transitions de vue (View Transitions API, avec repli sans animation) et petits hooks d'animation.
 *
 * Règle commune : transform et opacité seulement, 120 à 300 ms, rien si le mouvement est réduit.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { prefs } from './stores.ts'

const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

/** Vrai si le système ou les réglages de l'app demandent moins de mouvement. */
export const reducedMotion = (): boolean => prefs.get().motion === 'reduced' || (reduceQuery?.matches ?? false)

// ───────────────────────────── vibrations ──────────────────────────────────

/** Motifs de vibration, en ms. Courts : un retour sous le doigt, pas une alarme (sauf la fin d'un chrono). */
export const HAPTIC = {
  tap: 8,
  start: 14,
  cancel: 30,
  win: [14, 60, 26],
  loss: 22,
  done: [180, 90, 180],
} as const

/** Fait vibrer l'appareil si l'API existe (Android) et si le réglage « Vibrations » est actif. */
export function buzz(pattern: number | readonly number[]): void {
  if (!prefs.get().vibrations) return
  // Sans geste préalable de l'utilisateur, le navigateur refuse la vibration et le signale en erreur.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  try {
    navigator.vibrate?.(pattern as number | number[])
  } catch {
    // API absente ou refusée : sans importance
  }
}

// ───────────────────────────── transitions de vue ──────────────────────────

interface ViewTransitionLike {
  finished: Promise<void>
  ready: Promise<void>
}
type StartViewTransition = (update: () => void) => ViewTransitionLike

const startViewTransition = (): StartViewTransition | undefined =>
  typeof document === 'undefined' ? undefined : (document as unknown as { startViewTransition?: StartViewTransition }).startViewTransition

/** Vrai si le navigateur sait animer un changement de page (sinon : simple fondu CSS de la page). */
export const hasViewTransitions = (): boolean => startViewTransition() !== undefined

let lastTransition = 0

/**
 * Applique `update` (un changement d'état React, rendu de façon synchrone) dans une transition de vue.
 * `kind` est posé sur <html data-vt> pendant la transition : le CSS choisit l'animation.
 * Sans l'API, ou en mouvement réduit, `update` est appelé tel quel.
 */
export function viewTransition(kind: string, update: () => void, hooks: { after?: () => void; done?: () => void } = {}): void {
  const start = startViewTransition()
  if (!start || reducedMotion() || document.visibilityState !== 'visible') {
    update()
    hooks.done?.()
    return
  }
  const root = document.documentElement
  const token = ++lastTransition
  let updated = false
  const run = () => {
    if (updated) return
    updated = true
    flushSync(update)
    hooks.after?.()
  }
  root.dataset.vt = kind
  const done = () => {
    hooks.done?.()
    if (lastTransition === token) delete root.dataset.vt
  }
  try {
    const transition = start.call(document, run)
    transition.ready.catch(() => undefined)
    transition.finished.then(done, done)
  } catch {
    run()
    done()
  }
}

const inViewport = (el: Element): boolean => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth
}

/**
 * Transition de vue où un portrait voyage : `source` (un élément `data-hero`, visible à l'écran)
 * rejoint dans la nouvelle page l'élément qui porte la même clé, de préférence le portrait principal
 * (`data-hero-main`). Si l'un des deux manque, seule la page s'anime.
 */
export function heroTransition(kind: string, update: () => void, source: HTMLElement | null): void {
  const key = source?.dataset.hero
  const from = source && key && hasViewTransitions() && !reducedMotion() && inViewport(source) ? source : null
  let target: HTMLElement | undefined
  if (from) from.style.setProperty('view-transition-name', 'hero')
  viewTransition(kind, update, {
    after() {
      if (!from || !key) return
      if (from.isConnected) from.style.removeProperty('view-transition-name')
      const candidates = [...document.querySelectorAll<HTMLElement>(`[data-hero="${CSS.escape(key)}"]`)].filter((el) => el !== from && inViewport(el))
      target = candidates.find((el) => el.hasAttribute('data-hero-main')) ?? candidates[0]
      target?.style.setProperty('view-transition-name', 'hero')
    },
    done() {
      from?.style.removeProperty('view-transition-name')
      target?.style.removeProperty('view-transition-name')
    },
  })
}

// ───────────────────────────── hooks ───────────────────────────────────────

/**
 * Nombre qui roule vers sa valeur : de `from` au montage (si donné), puis de l'ancienne valeur à la nouvelle.
 * Renvoie la valeur à afficher (à arrondir par l'appelant). En mouvement réduit : la valeur, directement.
 */
export function useCountUp(target: number, options: { from?: number; duration?: number } = {}): number {
  const [shown, setShown] = useState(() => options.from ?? target)
  const current = useRef(shown)
  const duration = options.duration ?? 450
  useEffect(() => {
    const from = current.current
    if (from === target || typeof requestAnimationFrame !== 'function') return
    const length = reducedMotion() ? 0 : duration
    let frame = 0
    // L'horodatage d'une image peut précéder l'appel : on part de la première image, et on borne.
    let t0 = -1
    const tick = (now: number) => {
      if (t0 < 0) t0 = now
      const p = length === 0 ? 1 : Math.min(1, Math.max(0, (now - t0) / length))
      const value = p === 1 ? target : from + (target - from) * (1 - (1 - p) ** 3)
      current.current = value
      setShown(value)
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])
  return reducedMotion() ? target : shown
}

/**
 * Marque un élément à son arrivée à l'écran, une seule fois : `data-reveal="wait"` avant le premier
 * affichage, puis `data-reveal="in"` quand il devient visible. Le CSS fait le reste.
 * Sans IntersectionObserver, ou en mouvement réduit, l'élément n'est jamais masqué.
 */
export function useReveal<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reducedMotion() || typeof IntersectionObserver !== 'function') return
    el.dataset.reveal = 'wait'
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        el.dataset.reveal = 'in'
        observer.disconnect()
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return ref
}

/**
 * Vrai quand l'élément a défilé au-dessus de l'écran (sous la barre du haut) : sert à compacter
 * l'en-tête. Faux sans IntersectionObserver.
 */
export function useScrolledPast<T extends HTMLElement>(): [(el: T | null) => void, boolean] {
  // L'élément observé peut n'arriver qu'après un chargement : on le suit par un état, pas par un ref.
  const [el, setEl] = useState<T | null>(null)
  const [past, setPast] = useState(false)
  useEffect(() => {
    if (!el || typeof IntersectionObserver !== 'function') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < 80)
      },
      { rootMargin: '-56px 0px 0px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return [setEl, past]
}

/**
 * Cascade d'entrée d'une liste, au premier affichage seulement : `data-stagger` est posé sur le
 * conteneur puis retiré, pour que les éléments ajoutés ensuite (filtre, recherche) n'attendent pas.
 * Chaque enfant donne son rang dans `--i`.
 */
export function useStagger<T extends HTMLElement>(ref: RefObject<T | null>): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    el.dataset.stagger = ''
    const timer = setTimeout(() => delete el.dataset.stagger, 700)
    return () => clearTimeout(timer)
  }, [ref])
}

const FLIP_EASING = 'cubic-bezier(0.2, 0.7, 0.2, 1)'

/**
 * Réordonnancement en douceur d'une liste (tri, filtres, recherche) : les enfants qui portent
 * `data-flip` glissent de leur ancienne place à la nouvelle, les nouveaux apparaissent en fondu.
 * Technique FLIP : la mise en page change d'un coup, seul un transform l'accompagne.
 */
export function useFlip<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  const places = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const before = places.current
    const after = new Map<string, { x: number; y: number }>()
    const animate = before.size > 0 && !reducedMotion() && typeof el.animate === 'function'
    for (const child of el.children) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset.flip
      if (!id) continue
      // offsetLeft / offsetTop ignorent le défilement et les transforms en cours.
      const place = { x: child.offsetLeft, y: child.offsetTop }
      after.set(id, place)
      if (!animate) continue
      const old = before.get(id)
      if (!old) child.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: FLIP_EASING })
      else if (old.x !== place.x || old.y !== place.y)
        child.animate([{ transform: `translate(${old.x - place.x}px, ${old.y - place.y}px)` }, { transform: 'none' }], { duration: 260, easing: FLIP_EASING })
    }
    places.current = after
  })
  return ref
}
