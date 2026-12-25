import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ChampionBundle } from '../src/data/app-types.ts'
import { MY_CHAMPIONS } from '../src/data/constants.ts'
import type { Draft, Item } from '../src/data/schema.ts'
import { adviceFor, comboSteps, damageSplit, headline, itemSet, skillLevels } from './advice.ts'
import type { KnownMatch } from './advice.ts'

const read = <T>(path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) as T
const bundle = (id: string) => read<ChampionBundle>(`src/generated/champions/${id}.json`)
const draft = read<Draft>('data/learn/draft.json')
const { items } = read<{ items: Item[] }>('data/game/items.json')
const match = (me: string, enemies: string[], allies: string[] = []): KnownMatch => ({ kind: 'choose', me, enemies, allies })

describe('skillLevels', () => {
  it('ordre classique Q, E, W', () => {
    expect(skillLevels({ first: ['Q', 'E', 'W'], max: ['Q', 'E', 'W'], note: '' }).join('')).toBe('QEWQQRQEQEREEWWRWW')
  })
  it('chaque guide : 5 points par sort, 3 pour le R, aucun rang trop tôt', () => {
    for (const { id } of MY_CHAMPIONS) {
      const levels = skillLevels(bundle(id).guide!.skillOrder)
      const count = (k: string) => levels.filter((l) => l === k).length
      expect([count('Q'), count('W'), count('E'), count('R')], id).toEqual([5, 5, 5, 3])
      for (const k of ['Q', 'W', 'E']) levels.flatMap((l, i) => (l === k ? [i + 1] : [])).forEach((level, r) => expect(level).toBeGreaterThanOrEqual(2 * r + 1))
    }
  })
})

describe('adviceFor', () => {
  it('une équipe de tanks change le build de Katarina', () => {
    const calm = adviceFor(match('Katarina', []), bundle('Katarina'), draft)!
    const tanks = adviceFor(match('Katarina', ['Ornn', 'Sejuani', 'Ahri', 'Jinx', 'Leona']), bundle('Katarina'), draft)!
    expect(calm.plan.build.value.id).toBe('ap-burst')
    expect(tanks.detected.get('tanks')?.on).toBe(true)
    expect(tanks.plan.build.value.id).toBe('ad-onhit')
  })
  it('alliés tous AP : pris en compte seulement à quatre', () => {
    const allies = draft.damage.magic.filter((id) => id !== 'Katarina').slice(0, 4)
    expect(adviceFor(match('Katarina', [], allies), bundle('Katarina'), draft)!.plan.build.value.id).toBe('ad-onhit')
    expect(adviceFor(match('Katarina', [], allies.slice(1)), bundle('Katarina'), draft)!.plan.build.value.id).toBe('ap-burst')
  })
  it('dégâts : chaque champion connu dans un seul camp', () => {
    const split = damageSplit(['Ahri', 'Caitlyn', 'Inconnu'], draft)
    expect(split.magic).toEqual(['Ahri'])
    expect(split.physical).toEqual(['Caitlyn'])
  })
})

describe('itemSet', () => {
  it('tous les champions : objets connus, icônes présentes, format du client', () => {
    for (const { id } of MY_CHAMPIONS) {
      const b = bundle(id)
      const { plan } = adviceFor(match(id, []), b, draft)!
      const set = JSON.parse(itemSet('LaneLab', id, b.guide!, plan, items))
      expect(set).toMatchObject({ title: 'LaneLab', associatedMaps: [11] })
      expect(set.associatedChampions).toHaveLength(1)
      const all = set.blocks.flatMap((x: { items: { id: string; count: number }[] }) => x.items)
      for (const { id: item } of all) expect(existsSync(new URL(`../public/img/items/${item}.webp`, import.meta.url)), item).toBe(true)
      expect(set.blocks[2].items).toHaveLength(plan.items.length)
    }
  })
  it('deux potions : une ligne, deux exemplaires', () => {
    const b = bundle('Jinx')
    const { plan } = adviceFor(match('Jinx', []), b, draft)!
    expect(JSON.parse(itemSet('x', 'Jinx', b.guide!, plan, items)).blocks[0].items).toContainEqual({ id: '2003', count: 2 })
  })
})

describe('headline', () => {
  it('sépare l’idée du détail', () => {
    expect(headline('Charme (E), 12 s de cooldown : s’il te touche, recule.')).toEqual({ head: 'Charme (E), 12 s de cooldown', rest: 'S’il te touche, recule.' })
    expect(headline('Joue loin. Attends le 6.')).toEqual({ head: 'Joue loin', rest: 'Attends le 6.' })
  })
  it('phrase courte ou sans coupe : rien n’est perdu', () => {
    expect(headline('Joue loin.')).toEqual({ head: 'Joue loin.', rest: '' })
    const long = 'mot '.repeat(40)
    expect(headline(long)).toEqual({ head: '', rest: long })
  })
})

describe('comboSteps', () => {
  it('sorts en touches, le reste en texte', () => {
    expect(comboSteps('E1 → Q (dague) → auto → E sur la backline → Embrasement')).toEqual([
      { spell: 'E', note: '1' }, { spell: 'Q', note: 'dague' }, { text: 'auto' }, { spell: 'E', note: 'sur la backline' }, { text: 'Embrasement' },
    ])
  })
})
