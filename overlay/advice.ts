/**
 * Contenu des pages Build, Sorts et Leur équipe. Pur.
 *
 * Tout part des dix champions, connus dès l'écran de chargement. Ni l'or, ni les objets, ni le score de la
 * partie n'entrent ici : le conseil ne change pas une fois la partie commencée.
 */
import type { ChampionBundle } from '../src/data/app-types.ts'
import type { Draft, Guide, Item, Situation } from '../src/data/schema.ts'
import { findSheet } from '../src/lib/lane.ts'
import { detect, planBase, planBuild } from '../src/lib/plan.ts'
import type { Detection, Plan, PlannedItem } from '../src/lib/plan.ts'
import type { Match } from './types.ts'

export type KnownMatch = Extract<Match, { me: string }>

export interface Advice {
  plan: Plan
  detected: Map<Situation, Detection>
}

export function adviceFor(match: KnownMatch, bundle: ChampionBundle, draft: Draft | null): Advice | null {
  const { guide, otp } = bundle
  if (!guide) return null
  const detected = detect(match.enemies, guide.role, draft)
  const active = new Set<Situation>([...detected].filter(([, d]) => d.on).map(([s]) => s))
  if (draft && match.allies.length === 4) {
    const { magic, mixed } = draft.damage
    if (match.allies.every((a) => magic.includes(a))) active.add('ally-ap')
    if (match.allies.every((a) => a in draft.champions && !magic.includes(a) && !mixed.includes(a))) active.add('ally-ad')
  }
  const sheets = match.kind === 'lane' ? match.lane.flatMap((entry) => findSheet(bundle, entry) ?? []) : []
  return { plan: planBuild({ guide, otp, base: planBase(guide, sheets), enemies: match.enemies, active, detected }), detected }
}

/** Un objet choisi à cause de leur équipe, pas celui du guide. */
export const isAdapted = (item: PlannedItem): boolean => item.why.some((w) => !w.kept)

/** Dégâts adverses : combien de champions physiques, magiques ou mixtes. */
export function damageSplit(enemies: readonly string[], draft: Draft): { physical: string[]; magic: string[]; mixed: string[] } {
  const known = enemies.filter((e) => e in draft.champions)
  const magic = known.filter((e) => draft.damage.magic.includes(e))
  const mixed = known.filter((e) => !magic.includes(e) && draft.damage.mixed.includes(e))
  return { magic, mixed, physical: known.filter((e) => !magic.includes(e) && !mixed.includes(e)) }
}

export type SpellId = 'Q' | 'W' | 'E' | 'R'

/** Sort à monter à chaque niveau, de 1 à 18, d'après les trois premiers points et l'ordre de max du guide. */
export function skillLevels({ first, max }: Guide['skillOrder']): SpellId[] {
  const ranks: Record<SpellId, number> = { Q: 0, W: 0, E: 0, R: 0 }
  const out: SpellId[] = []
  for (let level = 1; level <= 18; level++) {
    // Règle du jeu : le rang r d'un sort de base demande le niveau 2r - 1.
    const free = (key: SpellId) => ranks[key] < 5 && level >= 2 * (ranks[key] + 1) - 1
    const pick = [6, 11, 16].includes(level) ? 'R' : ((first[level - 1] as SpellId | undefined) ?? (max as SpellId[]).find(free) ?? 'Q')
    ranks[pick]++
    out.push(pick)
  }
  return out
}

/** Numéros Riot de mes champions, attendus par le client pour un set d'objets. */
const CHAMPION_KEYS: Record<string, number> = { Katarina: 55, Akali: 84, Zed: 238, Twitch: 29, Samira: 360, Jinx: 222 }

/** Set d'objets au format que le client accepte dans Collection > Objets > Importer. */
export function itemSet(title: string, me: string, guide: Guide, plan: Plan, items: readonly Item[]): string {
  const ids = new Map(items.map((i) => [i.name, String(i.id)]))
  const block = (type: string, names: readonly string[]) => {
    const counts = new Map<string, number>()
    for (const name of names) {
      const id = ids.get(name)
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return { type, items: [...counts].map(([id, count]) => ({ id, count })) }
  }
  const main = plan.items.map((i) => i.name)
  const blocks = [
    block('Départ', plan.start.value.items),
    block('Bottes', [plan.boots.name]),
    block('Build, dans l’ordre', main),
    block('Selon la partie', guide.builds.find((b) => b.id === plan.build.value.id)!.situational.map((s) => s.item).filter((name) => !main.includes(name))),
  ]
  return JSON.stringify({
    title, associatedMaps: [11], associatedChampions: [CHAMPION_KEYS[me]].filter((k) => k !== undefined), blocks: blocks.filter((b) => b.items.length > 0),
  })
}

const HEAD_MAX = 80

/** Coupe une phrase de fiche en deux : l'idée à lire d'un coup d'œil, puis le détail. */
export function headline(text: string): { head: string; rest: string } {
  const cut = /( : |[.!?] )/.exec(text)
  if (!cut || cut.index > HEAD_MAX) return text.length <= HEAD_MAX ? { head: text, rest: '' } : { head: '', rest: text }
  const rest = text.slice(cut.index + cut[0].length)
  return { head: text.slice(0, cut.index), rest: rest.charAt(0).toLocaleUpperCase('fr') + rest.slice(1) }
}

export type ComboStep = { spell: SpellId; note: string } | { text: string }

/** « Q → E (dague du Q) → auto » en étapes, pour montrer les sorts en icônes. */
export function comboSteps(keys: string): ComboStep[] {
  return keys.split(' → ').map((step) => {
    const spell = /^([QWER])(\d?)(?: \((.+)\)| (.+))?$/.exec(step)
    if (!spell) return { text: step }
    return { spell: spell[1] as SpellId, note: [spell[2], spell[3] ?? spell[4]].filter(Boolean).join(' ') }
  })
}
