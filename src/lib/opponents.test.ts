import { describe, expect, it } from 'vitest'
import type { SheetRef } from '../data/app-types.ts'
import { filterByDifficulty, listOpponents, sortOpponents } from './opponents.ts'

const sheet = (enemy: string, difficulty: SheetRef['difficulty'], me = 'Katarina', role: SheetRef['role'] = 'mid'): SheetRef => ({
  me, enemy, role, difficulty, verdict: 'v', patch: '26.24',
})
const index = {
  champions: [
    { id: 'Ahri', name: 'Ahri', tags: [] }, { id: 'Zed', name: 'Zed', tags: [] }, { id: 'Yasuo', name: 'Yasuo', tags: [] },
    { id: 'Katarina', name: 'Katarina', tags: [] }, { id: 'MonkeyKing', name: 'Wukong', tags: [] }, { id: 'Leblanc', name: 'LeBlanc', tags: [] },
  ],
  pools: {
    patch: '26.24', source: 's', rank: 'r',
    mid: [{ id: 'Ahri', pick: 10 }, { id: 'Yasuo', pick: 8 }, { id: 'Zed', pick: 7 }, { id: 'Katarina', pick: 6 }, { id: 'Leblanc', pick: 4 }],
    adc: [], support: [],
  },
  sheets: [sheet('Ahri', 3), sheet('Zed', 2), sheet('MonkeyKing', 5), sheet('Leblanc', 4), sheet('Ahri', 1, 'Zed')],
}
const records = new Map([
  ['Katarina/mid/Ahri', { wins: 1, losses: 3 }],
  ['Katarina/mid/Zed', { wins: 0, losses: 2 }],
  ['Katarina/mid/Leblanc', { wins: 0, losses: 1 }],
  ['Katarina/mid/Yasuo', { wins: 3, losses: 1 }],
])
const list = listOpponents(index, 'Katarina', 'mid', records)
const ids = (l: { id: string }[]) => l.map((o) => o.id)

describe('listOpponents', () => {
  it('réunit le pool et les fiches, sans mon propre champion', () => {
    expect(ids(list).sort()).toEqual(['Ahri', 'Leblanc', 'MonkeyKing', 'Yasuo', 'Zed'])
    const yasuo = list.find((o) => o.id === 'Yasuo')!
    expect(yasuo.sheet).toBeNull()
    expect(yasuo.pick).toBe(8)
    const wukong = list.find((o) => o.id === 'MonkeyKing')!
    expect(wukong).toMatchObject({ name: 'Wukong', pick: null, key: 'Katarina/mid/MonkeyKing', record: null })
    expect(list.find((o) => o.id === 'Ahri')!.sheet?.difficulty).toBe(3)
  })
  it('fonctionne sans pools', () => {
    expect(ids(listOpponents({ ...index, pools: null }, 'Katarina', 'mid', new Map())).sort()).toEqual(['Ahri', 'Leblanc', 'MonkeyKing', 'Zed'])
    expect(listOpponents({ champions: [], pools: null, sheets: [] }, 'Katarina', 'mid', new Map())).toEqual([])
  })
})

describe('sortOpponents', () => {
  it('trie par popularité par défaut, hors pool à la fin', () => {
    expect(ids(sortOpponents(list, 'popular'))).toEqual(['Ahri', 'Yasuo', 'Zed', 'Leblanc', 'MonkeyKing'])
  })
  it('trie par ordre alphabétique sur le nom français', () => {
    expect(ids(sortOpponents(list, 'alpha'))).toEqual(['Ahri', 'Leblanc', 'MonkeyKing', 'Yasuo', 'Zed'])
  })
  it('trie par difficulté, du plus dur au plus facile, sans fiche à la fin', () => {
    expect(ids(sortOpponents(list, 'difficulty'))).toEqual(['MonkeyKing', 'Leblanc', 'Ahri', 'Zed', 'Yasuo'])
  })
  it('« mes pires » : pire winrate d’abord, à partir de 2 parties', () => {
    expect(ids(sortOpponents(list, 'worst'))).toEqual(['Zed', 'Ahri', 'Yasuo', 'Leblanc', 'MonkeyKing'])
  })
})

describe('filterByDifficulty', () => {
  it('ne garde que les fiches des difficultés choisies', () => {
    expect(ids(filterByDifficulty(list, [4, 5])).sort()).toEqual(['Leblanc', 'MonkeyKing'])
    expect(filterByDifficulty(list, [])).toHaveLength(5)
  })
})
