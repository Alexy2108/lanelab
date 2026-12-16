/**
 * Accès au stockage local qui ne plante jamais : navigation privée, quota plein
 * ou stockage désactivé retombent sur une copie en mémoire pour la session.
 */
import { useSyncExternalStore } from 'react'

export interface KeyValue {
  get(key: string): string | null
  /** Renvoie faux si la valeur n'a pu être gardée qu'en mémoire. */
  set(key: string, value: string): boolean
  remove(key: string): void
}

export function safeStorage(getStorage: () => Storage | undefined = () => globalThis.localStorage): KeyValue {
  let disk: Storage | undefined
  try {
    disk = getStorage()
    const probe = '__lanelab_probe__'
    disk?.setItem(probe, '1')
    disk?.removeItem(probe)
  } catch {
    disk = undefined
  }
  const memory = new Map<string, string>()
  return {
    get(key) {
      const cached = memory.get(key)
      if (cached !== undefined) return cached
      try {
        return disk?.getItem(key) ?? null
      } catch {
        return null
      }
    },
    set(key, value) {
      memory.set(key, value)
      try {
        if (!disk) return false
        disk.setItem(key, value)
        return true
      } catch {
        return false
      }
    },
    remove(key) {
      memory.delete(key)
      try {
        disk?.removeItem(key)
      } catch {
        // rien à faire
      }
    },
  }
}

export interface Store<T> {
  get(): T
  set(next: T): void
  update(fn: (current: T) => T): void
  subscribe(listener: () => void): () => void
  /** Vrai tant que la dernière écriture a atteint le stockage du navigateur. */
  persisted(): boolean
}

interface StoreOptions<T> {
  key: string
  storage: KeyValue
  /** Transforme une valeur lue (ou undefined) en état valide. Ne doit jamais lever. */
  revive: (raw: unknown) => T
  /** Combine l'état courant avec celui écrit par un autre onglet. Par défaut : l'autre onglet gagne. */
  merge?: (current: T, incoming: T) => T
}

function parse(text: string | null): unknown {
  if (text === null) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Petit magasin d'état persistant, synchronisé entre onglets. */
export function createStore<T>({ key, storage, revive, merge }: StoreOptions<T>): Store<T> {
  let value = revive(parse(storage.get(key)))
  let saved = true
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const l of listeners) l()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== key || e.newValue === null) return
      const incoming = revive(parse(e.newValue))
      value = merge ? merge(value, incoming) : incoming
      emit()
    })
  }

  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      saved = storage.set(key, JSON.stringify(next))
      emit()
    },
    update(fn) {
      this.set(fn(value))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    persisted: () => saved,
  }
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
