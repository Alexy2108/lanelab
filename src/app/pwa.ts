/** Service worker : hors ligne après la première visite, et invite de mise à jour. */
import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

let needRefresh = false
let offlineReady = false
let update: ((reload?: boolean) => Promise<void>) | null = null
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

/** Vérifie s'il existe une nouvelle version toutes les heures et au retour sur l'app. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000

export function startPwa(): void {
  if (!('serviceWorker' in navigator)) return
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh = true
      emit()
    },
    onOfflineReady() {
      offlineReady = true
      emit()
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => {
        if (navigator.onLine !== false) void registration.update().catch(() => undefined)
      }
      setInterval(check, CHECK_INTERVAL_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })
}

/**
 * Active la nouvelle version puis recharge la page.
 * On n'attend pas le rechargement du plugin : il ne se déclenche pas si la mise à jour arrive
 * pendant la toute première session (page ouverte avant l'installation du premier service worker).
 */
export function reloadForUpdate(): void {
  if (!update || !('serviceWorker' in navigator)) {
    location.reload()
    return
  }
  let done = false
  const reload = () => {
    if (done) return
    done = true
    location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  void update(true)
  // Filet de sécurité : si rien ne bouge, on recharge quand même.
  setTimeout(reload, 4000)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useNeedRefresh = (): boolean => useSyncExternalStore(subscribe, () => needRefresh, () => false)
export const useOfflineReady = (): boolean => useSyncExternalStore(subscribe, () => offlineReady, () => false)
