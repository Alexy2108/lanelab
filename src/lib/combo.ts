/**
 * Découpe d'un combo écrit à la main ("E1 → E2 → Q → auto → Embrasement") en étapes typées, pour
 * le rejouer pas à pas : sort (avec relance éventuelle), attaque de base, sort d'invocateur,
 * objet actif, ou déplacement écrit en clair.
 */
import type { SummonerKey } from '../data/schema.ts'

export type SpellLetter = 'P' | 'Q' | 'W' | 'E' | 'R'

export type ComboStep =
  | { kind: 'spell'; key: SpellLetter; recast?: string; note?: string }
  | { kind: 'auto'; many: boolean; note?: string }
  | { kind: 'summoner'; id: SummonerKey; note?: string }
  | { kind: 'item'; name: string; note?: string }
  | { kind: 'move'; text: string }

const SUMMONERS: [RegExp, SummonerKey][] = [
  [/^(flash|saut éclair)/i, 'flash'],
  [/^(embrasement|ignite)/i, 'ignite'],
  [/^(fatigue|exhaust)/i, 'exhaust'],
  [/^(barrière|barrier)/i, 'barrier'],
  [/^(soins|heal)/i, 'heal'],
  [/^(purge|cleanse)/i, 'cleanse'],
  [/^(fantôme|ghost)/i, 'ghost'],
]

/** "(dague du Q)" → "dague du Q" ; le reste tel quel. */
const clean = (note: string): string | undefined => {
  const t = note.trim().replace(/^\((.*)\)$/, '$1').trim()
  return t.length > 0 ? t : undefined
}

export function parseStep(raw: string, isItem: (name: string) => boolean = () => false): ComboStep {
  const s = raw.trim()
  const spell = /^([PQWER])([12])?(?![\p{L}\p{N}])\s*(.*)$/u.exec(s)
  if (spell) {
    const note = clean(spell[3]!)
    return { kind: 'spell', key: spell[1] as SpellLetter, ...(spell[2] ? { recast: spell[2] } : {}), ...(note ? { note } : {}) }
  }
  const auto = /^(autos?|AA)(?![\p{L}])\s*(.*)$/iu.exec(s)
  if (auto) {
    const note = clean(auto[2]!)
    return { kind: 'auto', many: /^autos$/i.test(auto[1]!), ...(note ? { note } : {}) }
  }
  for (const [re, id] of SUMMONERS) {
    const m = re.exec(s)
    if (m && !/\p{L}/u.test(s.charAt(m[0].length))) {
      const note = clean(s.slice(m[0].length))
      return { kind: 'summoner', id, ...(note ? { note } : {}) }
    }
  }
  const item = /^(.+?)\s*(\(.*\))?$/.exec(s)
  if (item && isItem(item[1]!)) {
    const note = clean(item[2] ?? '')
    return { kind: 'item', name: item[1]!, ...(note ? { note } : {}) }
  }
  return { kind: 'move', text: s }
}

/** "E → W → Q" : les étapes dans l'ordre (flèche, "->" ou ">"). */
export function parseCombo(keys: string, isItem?: (name: string) => boolean): ComboStep[] {
  return keys
    .split(/\s*(?:→|->|>)\s*/)
    .filter((s) => s.trim().length > 0)
    .map((s) => parseStep(s, isItem))
}
