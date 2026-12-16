/** Messages brefs en bas d'écran, avec une action optionnelle (« Annuler »). */
import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
  /** Durée d'affichage en ms ; 0 = jusqu'à ce qu'on le ferme. */
  duration: number
}

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

export function dismiss(id: number): void {
  if (!toasts.some((t) => t.id === id)) return
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function toast(text: string, options: { action?: Toast['action']; duration?: number } = {}): number {
  const id = nextId++
  const duration = options.duration ?? (options.action ? 6000 : 2600)
  const entry: Toast = { id, text, duration }
  if (options.action) entry.action = options.action
  // Un seul message éphémère à la fois : le nouveau remplace l'ancien.
  toasts = [...toasts.filter((t) => t.duration === 0), entry]
  emit()
  if (duration > 0) setTimeout(() => dismiss(id), duration)
  return id
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useToasts = (): Toast[] => useSyncExternalStore(subscribe, () => toasts, () => toasts)
