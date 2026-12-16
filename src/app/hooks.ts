import { useMemo, useSyncExternalStore } from 'react'

function mediaStore(query: string) {
  const mq = typeof matchMedia === 'function' ? matchMedia(query) : null
  return {
    subscribe(listener: () => void) {
      mq?.addEventListener('change', listener)
      return () => mq?.removeEventListener('change', listener)
    },
    get: () => mq?.matches ?? false,
  }
}

/** Vrai quand la fenêtre correspond à la requête média. */
export function useMediaQuery(query: string): boolean {
  const store = useMemo(() => mediaStore(query), [query])
  return useSyncExternalStore(store.subscribe, store.get, () => false)
}

/** Grand écran : navigation latérale et fiche en deux colonnes. */
export const useWide = (): boolean => useMediaQuery('(min-width: 900px)')

function ticker(intervalMs: number, active: boolean) {
  let now = Date.now()
  return {
    subscribe(listener: () => void) {
      if (!active) return () => {}
      // L'heure mémorisée peut dater : on la rafraîchit dès l'abonnement.
      now = Date.now()
      const id = setInterval(() => {
        now = Date.now()
        listener()
      }, intervalMs)
      return () => clearInterval(id)
    },
    get: () => now,
  }
}

/** Horloge qui force un rendu à intervalle régulier (chronos). Renvoie l'heure courante en ms. */
export function useNow(intervalMs: number, active = true): number {
  const store = useMemo(() => ticker(intervalMs, active), [intervalMs, active])
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
