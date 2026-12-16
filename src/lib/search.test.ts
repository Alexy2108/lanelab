import { describe, expect, it } from 'vitest'
import { matchScore, normalize, searchChampions } from './search.ts'

const champions = [
  { id: 'Ahri', name: 'Ahri' },
  { id: 'AurelionSol', name: 'Aurelion Sol' },
  { id: 'Kaisa', name: "Kai'Sa" },
  { id: 'Katarina', name: 'Katarina' },
  { id: 'Khazix', name: "Kha'Zix" },
  { id: 'Leblanc', name: 'LeBlanc' },
  { id: 'MasterYi', name: 'Maître Yi' },
  { id: 'MissFortune', name: 'Miss Fortune' },
  { id: 'MonkeyKing', name: 'Wukong' },
  { id: 'Nunu', name: 'Nunu et Willump' },
  { id: 'TwistedFate', name: 'Twisted Fate' },
  { id: 'Velkoz', name: "Vel'Koz" },
  { id: 'DrMundo', name: 'Dr. Mundo' },
]
const ids = (q: string) => searchChampions(q, champions).map((c) => c.id)

describe('normalize', () => {
  it('retire accents, casse, espaces et ponctuation', () => {
    expect(normalize("Kai'Sa")).toBe('kaisa')
    expect(normalize('  Maître Yi ')).toBe('maitreyi')
    expect(normalize('Dr. Mundo')).toBe('drmundo')
    expect(normalize('ÉÈÊ çà')).toBe('eeeca')
    expect(normalize('Kha’Zix')).toBe('khazix')
  })
})

describe('searchChampions', () => {
  it('renvoie toute la liste pour une recherche vide', () => {
    expect(ids('')).toHaveLength(champions.length)
    expect(ids("  ' ")).toHaveLength(champions.length)
  })
  it('trouve malgré les espaces, apostrophes et accents', () => {
    expect(ids('kai sa')).toEqual(['Kaisa'])
    expect(ids('khazix')).toEqual(['Khazix'])
    expect(ids('KHA ZIX')).toEqual(['Khazix'])
    expect(ids('maitre')).toEqual(['MasterYi'])
    expect(ids('velkoz')).toEqual(['Velkoz'])
  })
  it("trouve par l'id Data Dragon comme par le nom français", () => {
    expect(ids('wukong')).toEqual(['MonkeyKing'])
    expect(ids('monkey')).toEqual(['MonkeyKing'])
    expect(ids('master')).toEqual(['MasterYi'])
  })
  it('trouve par mot, initiales et surnoms', () => {
    expect(ids('fortune')).toEqual(['MissFortune'])
    expect(ids('mundo')).toEqual(['DrMundo'])
    expect(ids('tf')).toEqual(['TwistedFate'])
    expect(ids('mf')).toEqual(['MissFortune'])
    expect(ids('lb')).toEqual(['Leblanc'])
    expect(ids('asol')).toEqual(['AurelionSol'])
    expect(ids('willump')).toEqual(['Nunu'])
  })
  it('classe les débuts de nom avant les correspondances internes', () => {
    expect(ids('ka')).toEqual(['Kaisa', 'Katarina'])
    expect(ids('a')[0]).toBe('Ahri')
    expect(ids('sol')).toEqual(['AurelionSol'])
  })
  it('tolère une faute de frappe à partir de 4 lettres', () => {
    expect(ids('katrina')).toEqual(['Katarina'])
    expect(ids('kaatrina')).toEqual(['Katarina'])
    expect(ids('ahir')).toEqual(['Ahri'])
    expect(ids('xyz')).toEqual([])
    expect(ids('zzzz')).toEqual([])
  })
})

describe('matchScore', () => {
  it('donne la priorité au nom exact', () => {
    expect(matchScore('ahri', { id: 'Ahri', name: 'Ahri' })).toBe(100)
    expect(matchScore('garen', { id: 'Ahri', name: 'Ahri' })).toBe(0)
  })
})
