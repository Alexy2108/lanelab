/** Mise en forme française des nombres, durées et dates. */
import type { WinLoss } from './state.ts'

const int = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const dec1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const NBSP = ' '

/** 12400 → "12 400". */
export const formatInt = (n: number): string => int.format(n).replace(/[  ]/g, NBSP)

/** 48.3 → "48,3 %". */
export const formatPercent = (n: number, digits: 0 | 1 = 1): string =>
  `${digits === 1 ? dec1.format(n) : int.format(Math.round(n))}${NBSP}%`

/** 0.75 → "75 %", null → "–". */
export const formatRate = (rate: number | null): string => (rate === null ? '–' : formatPercent(rate * 100, 0))

/** { wins: 3, losses: 1 } → "3V 1D". */
export const formatRecord = (r: WinLoss): string => `${r.wins}V${NBSP}${r.losses}D`

/**
 * Cooldown Data Dragon → texte : "12" → "12 s", "9/8/7/6/5" → "9 / 8 / 7 / 6 / 5 s".
 * Renvoie null quand il n'y a pas de cooldown exploitable ("", "0").
 */
export function formatCooldown(burn: string | undefined | null): string | null {
  if (!burn) return null
  const parts = burn.split('/').map((p) => p.trim()).filter((p) => p.length > 0)
  if (parts.length === 0 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null
  // Data Dragon donne 0 ou une fraction de seconde pour les sorts à charges ou à munitions
  // (Piège-yordle, Torrent, Extirpation…) : un chiffre pareil induirait en erreur, on le tait.
  if (parts.every((p) => Number(p) < 3)) return null
  return `${parts.map((p) => p.replace('.', ',')).join(' / ')}${NBSP}s`
}

/** Secondes → "14:35" (minutes non bornées : "62:05"). */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Compte à rebours : "4:32" au-delà d'une minute, "45" en dessous. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return s >= 60 ? formatClock(s) : String(s)
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const hourMinute = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

const startOfDay = (ts: number): number => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "aujourd'hui 21:40", "hier", "12 déc.", "3 janv. 2026". */
export function formatDay(ts: number, now: number = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000)
  if (days === 0) return `aujourd'hui ${hourMinute.format(ts)}`
  if (days === 1) return 'hier'
  if (days > 1 && days < 7) return `il y a ${days} jours`
  return new Date(ts).getFullYear() === new Date(now).getFullYear() ? dayMonth.format(ts) : dayMonthYear.format(ts)
}

/** Élision française : "d'Ahri", "de Zed". */
export const de = (name: string): string => (/^[aeiouyàâéèêîôû]/i.test(name) && !/^y/i.test(name) ? `d'${name}` : `de ${name}`)

/**
 * Typographie française à l'affichage : jamais de retour à la ligne avant « ? ! : ; » » ou « % »,
 * après « « », dans « 11 568 », ni au milieu de « est-il » ou « a-t-elle ». Le contenu reste écrit avec des espaces
 * et des traits d'union ordinaires ; seul le texte affiché change.
 */
export function typo(text: string): string {
  return text
    .replace(/ ([?!:;»%])/g, ' $1')
    .replace(/(\d) (?=\d{3}(?!\d))/g, '$1 ')
    .replace(/« /g, '« ')
    .replace(/(\p{L})-(t-)?(il|elle|on|ils|elles|ce|tu|vous|je|nous)(?!\p{L})/gu, (_m, before: string, t: string | undefined, pronoun: string) =>
      `${before}‑${t ? 't‑' : ''}${pronoun}`,
    )
}

/** Ce que le nom d'une page de runes ajoute à sa rune principale : « Tempo mortel, Sorcellerie » donne « Sorcellerie ». */
export function runeVariant(page: { name: string; keystone: string }): string {
  if (!page.name.startsWith(page.keystone)) return page.name
  return page.name.slice(page.keystone.length).replace(/^[\s,(]+|\)$/g, '')
}

const TIER_NAMES: Record<string, string> = {
  iron: 'Fer', bronze: 'Bronze', silver: 'Argent', gold: 'Or', platinum: 'Platine', emerald: 'Émeraude',
  diamond: 'Diamant', master: 'Maître', grandmaster: 'Grand Maître', challenger: 'Challenger',
}
const DIVISIONS = ['', 'I', 'II', 'III', 'IV']

/** "gold", 4 → "Or IV" ; à partir de Maître, sans division. */
export function formatTier(tier: string, div: number): string {
  const name = TIER_NAMES[tier] ?? tier
  return ['master', 'grandmaster', 'challenger'].includes(tier) ? name : `${name} ${DIVISIONS[div] ?? ''}`.trim()
}

/** "Or IV · 57 LP". */
export const formatRank = (rank: { tier: string; div: number; lp: number }): string => `${formatTier(rank.tier, rank.div)} · ${rank.lp}${NBSP}LP`
