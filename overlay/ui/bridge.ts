import { useSyncExternalStore } from 'react'
import type { Command, OverlayState } from '../types.ts'

interface Bridge {
  state: () => Promise<OverlayState>
  onState: (listener: (state: OverlayState) => void) => void
  send: (command: Command) => void
}

const bridge = (window as unknown as { overlay: Bridge }).overlay

export const send = (command: Command): void => bridge.send(command)

let current: OverlayState | null = null
const listeners = new Set<() => void>()
const publish = (s: OverlayState) => {
  current = s
  for (const l of listeners) l()
}
bridge.onState(publish)
void bridge.state().then((s) => {
  if (!current) publish(s)
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useOverlay = (): OverlayState | null => useSyncExternalStore(subscribe, () => current)
