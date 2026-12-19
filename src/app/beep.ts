/**
 * Bip de fin de chrono : deux notes courtes synthétisées avec Web Audio, sans fichier son.
 * Désactivé par défaut (Réglages). Sur iPhone, une web app ne vibre pas : le bip la remplace.
 * Le navigateur n'autorise le son qu'après un toucher : le contexte audio s'ouvre quand le joueur
 * lance un chrono (`primeBeep`), et le bip joue ensuite quand le chrono revient.
 */
import { prefs } from './stores.ts'

type AudioCtor = typeof AudioContext
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  if (ctx) return ctx
  if (typeof window === 'undefined') return null
  const Ctor: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  return ctx
}

/** À appeler pendant un geste (toucher) : ouvre ou réveille le contexte audio. */
export function primeBeep(): void {
  if (!prefs.get().beep) return
  const c = audio()
  if (c && c.state !== 'running') void c.resume().catch(() => {})
}

/** Une note : attaque rapide, extinction douce, pour un son net qui ne claque pas. */
function note(c: AudioContext, freq: number, at: number, length: number, volume: number) {
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, at)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  osc.connect(gain).connect(c.destination)
  osc.start(at)
  osc.stop(at + length + 0.02)
}

/** Le chrono est revenu : deux notes montantes, un tiers de seconde en tout. */
export function beep(force = false): void {
  if (!force && !prefs.get().beep) return
  const c = audio()
  if (!c) return
  if (c.state !== 'running') void c.resume().catch(() => {})
  try {
    const t = c.currentTime + 0.02
    note(c, 880, t, 0.14, 0.22)
    note(c, 1318.5, t + 0.13, 0.2, 0.2)
  } catch {
    // Audio indisponible : le flash à l'écran et la vibration restent.
  }
}
