/**
 * Sorts cités dans les textes : retrouve « Filet de calibre 90 (E) », « le Filet » ou « ton E » et
 * donne la touche à afficher. Le nom d'un sort est dur à retenir, sa touche non : partout où un sort
 * est nommé, l'app montre d'abord Q, W, E ou R.
 *
 * Le contenu garde son texte simple ; tout se joue à l'affichage. Pur, sans React.
 */
import type { SlimKit, SpellKeyId, SpellRef } from '../data/app-types.ts'

/** À qui est le sort : mon champion, l'adversaire de la fiche, ou un autre champion (guides, leçons). */
export type SpellSide = 'me' | 'enemy' | 'other'

export interface SpellName {
  name: string
  key: SpellKeyId
  side: SpellSide
  /** Touche affichée quand elle dit plus que `key` : "QE" pour un sort de Hwei. */
  label?: string
  /** Raccourci (« Grappin ») : il s'efface devant un autre nom du jeu écrit pareil. */
  short?: true
}

/** Un morceau de texte, ou un sort cité. */
export type Segment =
  | string
  | {
      key: SpellKeyId
      /** Touche telle qu'écrite : "E", ou "R2" pour une réactivation. */
      label: string
      /** Nom écrit dans le texte, vide quand seule la touche est citée. */
      name: string
      /** Absent quand le texte ne dit pas à qui est le sort. */
      side?: SpellSide
    }

export interface SpellMatcher {
  names: ReadonlyMap<string, SpellName[]>
  regex: RegExp
}

/**
 * Le premier mot d'un sort suffit souvent à le désigner (« sa Capture », « le Grappin »). Pas ceux-ci :
 * en début de phrase, ce sont des mots ordinaires.
 */
const NOT_SHORT: Record<string, readonly string[]> = {
  Akali: ['Lancer', 'Vague', 'Marque'],
  Aurora: ['Entre'],
  Elise: ['Araignée'],
  Orianna: ['Attaque'],
  Smolder: ['Dragon'],
  Syndra: ['Force'],
  TwistedFate: ['Bonne'],
  Zed: ['Marque'],
}

/** Raccourcis que le premier mot ne donne pas, et noms de réactivation absents des kits. */
const EXTRA: Record<string, Partial<Record<SpellKeyId, readonly string[]>>> = {
  Ashe: { R: ['Flèche de cristal'] },
  Hwei: {
    Q: ['Désastre', 'Feu dévastateur=QQ', 'Éclair enflammé=QW', 'Champ de lave=QE'],
    W: ['Sérénité', 'Ruisseau=WQ', 'Étang=WW'],
    E: ['Tourment', 'Visage effroyable=EQ', 'Œil des abysses=EW', 'Mâchoires chatoyantes=EE'],
  },
  Jinx: { R: ['Super roquette'] },
  Riven: { R: ['Taillade du vent'] },
  Smolder: { Q: ['Boule de feu'], E: ['Flap'] },
  Swain: { R: ['Éruption démoniaque'] },
  Ziggs: { R: ['Méga bombe'] },
}

const SHORT_MIN = 4

/** Espaces insécables et apostrophes typographiques ramenés à leur forme simple. */
const plain = (s: string): string => s.replace(/[\u00a0\u202f]/g, ' ').replace(/’/g, "'").trim()

/** Noms complets d'un sort : « Araignée explosive/Frénésie symbiotique » en donne trois, « Zap ! » deux. */
export function fullNames(name: string): string[] {
  const whole = plain(name)
  const forms = [whole, ...whole.split(/ \| |\//)].map((n) => n.trim()).filter((n) => n.length > 1)
  return [...new Set(forms.flatMap((n) => (/ [!?]$/.test(n) ? [n, n.replace(/ [!?]$/, '')] : [n])))]
}

/** Tous les noms sous lesquels les sorts d'un kit peuvent être cités. */
export function kitNames(kit: SlimKit, side: SpellSide): SpellName[] {
  const spells: { key: SpellKeyId; name: string }[] = [...kit.spells, { key: 'P', name: kit.passive.name }]
  const out: SpellName[] = spells.flatMap((s) => [
    ...fullNames(s.name).map((name) => ({ name, key: s.key, side })),
    ...(EXTRA[kit.id]?.[s.key] ?? []).map((extra) => {
      const [name = extra, label] = extra.split('=')
      return { name, key: s.key, side, ...(label && { label }) }
    }),
  ])
  const taken = new Set(out.map((n) => n.name))
  // Raccourcis : le premier mot, et ce qui suit « : » (« Ordre : Dissonance »). Commun à deux sorts
  // (« Ordre » d'Orianna), un raccourci ne désigne ni l'un ni l'autre.
  const shorts = new Map<string, Set<SpellKeyId>>()
  for (const s of spells) {
    for (const name of fullNames(s.name)) {
      const parts = [name.split(' ')[0]!, ...name.split(' : ').slice(1)]
      for (const part of parts) {
        if (part === name || part.length < SHORT_MIN || !/^[\p{L}' -]+$/u.test(part) || NOT_SHORT[kit.id]?.includes(part)) continue
        shorts.set(part, (shorts.get(part) ?? new Set()).add(s.key))
      }
    }
  }
  for (const [name, keys] of shorts) if (keys.size === 1 && !taken.has(name)) out.push({ name, key: [...keys][0]!, side, short: true })
  // « Deux Sphères », « ses Morsures » : le pluriel d'un nom en un mot.
  const singles = out.filter((n) => /^[\p{L}-]+[^sxz\P{L}]$/u.test(n.name))
  for (const n of singles) if (!out.some((o) => o.name === `${n.name}s`)) out.push({ ...n, name: `${n.name}s` })
  return out
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pattern = (name: string): string => escape(name).replace(/ /g, '[ \\u00a0\\u202f]').replace(/'/g, "['’]")

/**
 * `names` : les sorts à reconnaître. `ignore` : des noms à laisser tels quels même s'ils contiennent
 * un sort (« Barrière » est un sort d'invocateur, « Coup de grâce » une rune).
 */
export function compileSpells(names: readonly SpellName[], ignore: readonly string[] = []): SpellMatcher {
  const others = ignore.map(plain)
  const reserved = new Set(others)
  const map = new Map<string, SpellName[]>()
  for (const n of names) {
    if (n.short && reserved.has(n.name)) continue
    const list = map.get(n.name) ?? []
    if (!list.some((x) => x.key === n.key && x.side === n.side)) map.set(n.name, [...list, n])
  }
  // Parmi les autres noms du jeu, seuls comptent ceux qui contiennent un sort (« Lame du roi déchu »).
  const spellNames = [...map.keys()]
  const masks = others.filter((o) => !map.has(o) && spellNames.some((n) => ` ${o} `.includes(` ${n} `)))
  const all = [...new Set([...spellNames, ...masks])].sort((a, b) => b.length - a.length)
  const paren = '(?:[ \\u00a0]\\((?<paren>P|[QWER]{1,2}[123]?)(?:, (?<rest>[^)]*))?\\))?'
  const named = all.length > 0 ? `(?<name>${all.map(pattern).join('|')})(?![\\p{L}\\p{N}-])${paren}|` : ''
  return { names: map, regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${named}(?<bare>[QWER]{1,2}[123]?)(?![\\p{L}\\p{N}'’]))`, 'gu') }
}

const MINE = /(?:^|[^\p{L}])(?:ton|ta|tes)[ \u00a0]$/iu
const THEIRS = /(?:^|[^\p{L}])(?:son|sa|ses|leur|leurs)[ \u00a0]$/iu

/** À qui, d'après le mot juste avant : « ton E », « son E ». */
function sideBefore(text: string, index: number): 'me' | 'enemy' | undefined {
  const before = text.slice(Math.max(0, index - 8), index)
  return MINE.test(before) ? 'me' : THEIRS.test(before) ? 'enemy' : undefined
}

/** Découpe un texte en morceaux ordinaires et sorts cités. */
export function splitSpells(text: string, matcher: SpellMatcher): Segment[] {
  const out: Segment[] = []
  const push = (s: string) => {
    if (!s) return
    if (typeof out.at(-1) === 'string') out[out.length - 1] += s
    else out.push(s)
  }
  let last = 0
  for (const m of text.matchAll(matcher.regex)) {
    const { name, paren, rest, bare } = m.groups as { name?: string; paren?: string; rest?: string; bare?: string }
    push(text.slice(last, m.index))
    last = m.index + m[0].length
    const before = sideBefore(text, m.index)
    if (bare) {
      out.push({ key: bare[0] as SpellKeyId, label: bare, name: '', ...(before && { side: before }) })
      continue
    }
    const known = matcher.names.get(plain(name!)) ?? []
    // La touche écrite entre parenthèses tranche, puis le possessif qui précède.
    let found = paren ? known.filter((n) => n.key === paren[0]) : known
    if (found.length > 1) found = found.filter((n) => !before || n.side === before)
    const key = paren ? (paren[0] as SpellKeyId) : new Set(found.map((n) => n.key)).size === 1 ? found[0]!.key : undefined
    if (!key || (known.length === 0 && !paren)) {
      push(m[0])
      continue
    }
    const sides = new Set(found.map((n) => n.side))
    const side = sides.size === 1 ? found[0]!.side : before
    out.push({ key, label: paren ?? found[0]?.label ?? key, name: name!, ...(side && { side }) })
    if (rest) push(` (${rest})`)
  }
  push(text.slice(last))
  return out
}

/** Même chose en texte simple, là où aucune mise en forme n'est possible : « Filet de calibre 90 (E) ». */
export function withKeys(text: string, matcher: SpellMatcher): string {
  return splitSpells(text, matcher)
    .map((s) => (typeof s === 'string' ? s : !s.name ? s.label : s.key === 'P' ? `${s.name} (passif)` : `${s.name} (${s.label})`))
    .join('')
}

interface CitedOptions {
  /** Champions dont tous les sorts comptent, même nommés d'un seul mot. */
  mine?: readonly string[]
  /** Champions à écarter : leurs sorts sont déjà connus de la page. */
  skip?: readonly string[]
  /** Noms du jeu à ne pas prendre pour un sort (objets, runes…). */
  ignore?: readonly string[]
  nameOf: (id: string) => string
}

/**
 * Sorts d'autres champions cités dans des textes, pour n'embarquer que ceux-là. Un nom d'un seul mot
 * (« Riposte », « Rebond ») peut être un mot ordinaire : il ne compte que si son champion est nommé
 * dans le même texte.
 */
export function citedSpells(texts: readonly string[], kits: readonly SlimKit[], { mine = [], skip = [], ignore = [], nameOf }: CitedOptions): SpellRef[] {
  const reserved = new Set(ignore.map(plain))
  const known = new Map<string, SpellRef[]>()
  for (const kit of kits) {
    if (skip.includes(kit.id)) continue
    for (const { name, key, short } of kitNames(kit, 'other')) {
      if (short || reserved.has(name)) continue
      known.set(name, [...(known.get(name) ?? []), { name, key, champion: kit.id }])
    }
  }
  const { regex } = compileSpells([...known.values()].flat().map((c) => ({ ...c, side: 'other' as const })), ignore)
  const found = new Map<string, SpellRef>()
  for (const text of texts) {
    for (const m of text.matchAll(regex)) {
      const name = plain(m.groups?.name ?? '')
      if (!name || found.has(name)) continue
      const owners = known.get(name) ?? []
      const owner =
        owners.find((o) => mine.includes(o.champion)) ??
        owners.find((o) => text.includes(nameOf(o.champion))) ??
        (name.includes(' ') && owners.length === 1 ? owners[0] : undefined)
      if (owner) found.set(name, owner)
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}
