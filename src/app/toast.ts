/** Messages brefs en bas d'écran, avec une action optionnelle (« Annuler »). */
import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
  /** Durée d'affichage en ms ; 0 = jusqu'à ce qu'on le ferme. */
  duration: number
  /** Vrai pendant l'animation de sortie, juste avant de disparaître. */
  leaving?: boolean
}

/** Durée de l'animation de sortie (voir `.toast.is-leaving`). */
const LEAVE_MS = 160

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

/** Ferme un message : il s'efface, puis il est retiré. */
export function dismiss(id: number): void {
  const entry = toasts.find((t) => t.id === id)
  if (!entry || entry.leaving) return
  toasts = toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t))
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, LEAVE_MS)
}

export function toast(text: string, options: { action?: Toast['action']; duration?: number } = {}): number {
  const id = nextId++
  const duration = options.duration ?? (options.action ? 6000 : 2600)
  const entry: Toast = { id, text, duration }
  if (options.action) entry.action = options.action
  // Un seul message éphémère à la fois : le nouveau remplace l'ancien, sans attendre sa sortie.
  toasts = [...toasts.filter((t) => t.duration === 0 && !t.leaving), entry]
  emit()
  if (duration > 0) setTimeout(() => dismiss(id), duration)
  return id
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useToasts = (): Toast[] => useSyncExternalStore(subscribe, () => toasts, () => toasts)
