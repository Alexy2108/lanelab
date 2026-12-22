/**
 * Texte de contenu où chaque sort cité montre sa touche : [E] Filet de calibre 90.
 *
 * `SpellScope` dit de qui parle le texte (mon champion, l'adversaire de la fiche), `Txt` l'affiche.
 * Hors de tout `SpellScope`, ou tant que les kits ne sont pas chargés, `Txt` rend le texte tel quel.
 */
import { createContext, use } from 'react'
import type { ReactNode } from 'react'
import { INDEX, peekBundle, peekLearn } from '../app/content.ts'
import type { SpellRef } from '../data/app-types.ts'
import { typo } from '../lib/format.ts'
import { compileSpells, kitNames, splitSpells } from '../lib/spells.ts'
import type { SpellMatcher, SpellName } from '../lib/spells.ts'

const Scope = createContext<SpellMatcher | null>(null)

let others: string[] | undefined
/** Noms du jeu qui ne sont pas des sorts de champion, à ne pas confondre avec eux. */
function otherNames(): string[] {
  others ??= [
    ...INDEX.items.map((i) => i.name),
    ...INDEX.summoners.map((s) => s.name),
    ...INDEX.champions.map((c) => c.name),
    ...(INDEX.runes?.trees.flatMap((t) => [t.name, ...t.slots.flat().map((r) => r.name)]) ?? []),
  ]
  return others
}

const cache = new Map<string, SpellMatcher>()
const compiled = (key: string, names: () => SpellName[]): SpellMatcher => {
  let matcher = cache.get(key)
  if (!matcher) {
    matcher = compileSpells(names(), otherNames())
    cache.set(key, matcher)
  }
  return matcher
}

const fromRefs = (refs: readonly SpellRef[] | undefined): SpellName[] => (refs ?? []).map((r) => ({ name: r.name, key: r.key, side: 'other' }))

/** Fiche : mes sorts et ceux des adversaires. Sans adversaire : mon guide, avec les sorts des autres champions qu'il cite. */
function matcherFor(me: string, enemies: readonly string[]): SpellMatcher | null {
  const bundle = peekBundle(me)
  if (!bundle) return null
  return compiled(`${me}|${enemies.join('+')}`, () => {
    const mine = bundle.kits[me]
    return [
      ...(mine ? kitNames(mine, 'me') : []),
      ...enemies.flatMap((id) => (bundle.kits[id] ? kitNames(bundle.kits[id], 'enemy') : [])),
      ...(enemies.length === 0 ? fromRefs(bundle.refs) : []),
    ]
  })
}

/** Leçons et aide à la draft : tous les sorts qu'elles citent, sans dire « à moi » ou « à lui ». */
function learnMatcher(): SpellMatcher | null {
  const learn = peekLearn()
  return learn ? compiled('learn', () => fromRefs(learn.refs)) : null
}

type SpellScopeProps = { children: ReactNode } & ({ me: string; enemies?: readonly string[]; learn?: never } | { learn: true; me?: never; enemies?: never })

export function SpellScope({ children, me, enemies = [], learn }: SpellScopeProps) {
  return <Scope value={learn ? learnMatcher() : matcherFor(me, enemies)}>{children}</Scope>
}

export function Txt({ children: text }: { children: string }) {
  const matcher = use(Scope)
  if (!matcher) return typo(text)
  return splitSpells(text, matcher).map((part, i) => {
    if (typeof part === 'string') return typo(part)
    const [first = '', ...rest] = typo(part.name).split(' ')
    return (
      <span className={`sp${part.side ? ` sp--${part.side}` : ''}`} key={i}>
        <span className="sp__head">
          <kbd className="sp__key">{part.key === 'P' ? 'Passif' : part.label}</kbd>
          {first && <span className="sp__name">{` ${first}`}</span>}
        </span>
        {rest.length > 0 && <span className="sp__name">{` ${rest.join(' ')}`}</span>}
      </span>
    )
  })
}
