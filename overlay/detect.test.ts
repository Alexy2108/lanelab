import { describe, expect, it } from 'vitest'
import champions from '../data/game/champions.json'
import { MY_CHAMPIONS } from '../src/data/constants.ts'
import { detect, readPlayers } from './detect.ts'
import type { Known } from './detect.ts'
import { cleanSettings, DEFAULT_SETTINGS } from './types.ts'

const known: Known = { champions: champions.champions, mine: MY_CHAMPIONS }
const player = (raw: string, team: string, position: string, name = raw, championName = raw) => ({
  championName, rawChampionName: `game_character_displayname_${raw}`, position, team, riotId: `${name}#EUW`, riotIdGameName: name,
  scores: { kills: 3 }, items: [],
})
const run = (me: string, list: unknown) => detect(me, readPlayers(list), known)

describe('detect', () => {
  it('mid : prend le mid adverse, pas celui de mon équipe', () => {
    const list = [player('Katarina', 'CHAOS', 'MIDDLE', 'Moi'), player('Garen', 'CHAOS', 'TOP'), player('Zed', 'ORDER', 'JUNGLE'), player('Ahri', 'ORDER', 'MIDDLE')]
    expect(run('Moi#EUW', list)).toEqual({ kind: 'lane', me: 'Katarina', lane: [{ role: 'mid', enemy: 'Ahri' }], enemies: ['Zed', 'Ahri'], allies: ['Garen'] })
  })
  it('botlane : ADC puis support', () => {
    const list = [player('Thresh', 'CHAOS', 'UTILITY'), player('Caitlyn', 'CHAOS', 'BOTTOM'), player('Jinx', 'ORDER', 'BOTTOM', 'Moi')]
    expect(run('Moi#EUW', list)).toMatchObject({ kind: 'lane', me: 'Jinx', lane: [{ role: 'adc', enemy: 'Caitlyn' }, { role: 'support', enemy: 'Thresh' }] })
  })
  it('même champion des deux côtés : mon pseudo tranche', () => {
    const list = [player('Zed', 'ORDER', 'MIDDLE', 'Autre'), player('Zed', 'CHAOS', 'MIDDLE', 'Moi')]
    expect(run('Moi#EUW', list)).toMatchObject({ kind: 'lane', me: 'Zed', lane: [{ role: 'mid', enemy: 'Zed' }] })
  })
  it('même pseudo, tag différent : le tag tranche', () => {
    const list = [{ ...player('Ahri', 'ORDER', 'MIDDLE', 'Moi'), riotId: 'Moi#NA1' }, player('Akali', 'CHAOS', 'MIDDLE', 'Moi')]
    expect(run('Moi#EUW', list)).toMatchObject({ me: 'Akali' })
  })
  it('sans poste (partie perso, contre l’IA) : les adversaires à faire défiler', () => {
    const list = [player('Akali', 'ORDER', 'NONE', 'Moi'), player('Syndra', 'CHAOS', 'NONE'), player('Garen', 'CHAOS', '')]
    expect(run('Moi#EUW', list)).toEqual({ kind: 'choose', me: 'Akali', enemies: ['Syndra', 'Garen'], allies: [] })
  })
  it('hors de mon poste habituel : pas de fiche imposée', () => {
    const list = [player('Akali', 'ORDER', 'TOP', 'Moi'), player('Ahri', 'CHAOS', 'MIDDLE'), player('Garen', 'CHAOS', 'TOP')]
    expect(run('Moi#EUW', list)).toMatchObject({ kind: 'choose' })
  })
  it('noms internes et noms français', () => {
    const list = [player('Katarina', 'ORDER', 'MIDDLE', 'Moi'), player('FIDDLESTICKS', 'CHAOS', 'MIDDLE', 'x', 'Fiddlesticks')]
    expect(run('Moi#EUW', list)).toMatchObject({ lane: [{ enemy: 'Fiddlesticks' }] })
    const raw = [player('Katarina', 'ORDER', 'MIDDLE', 'Moi'), { ...player('', 'CHAOS', 'MIDDLE', 'x', 'Maître Yi') }]
    expect(run('Moi#EUW', raw)).toMatchObject({ lane: [{ enemy: 'MasterYi' }] })
  })
  it('champion sans fiches, chargement, réponse inattendue', () => {
    expect(run('Moi#EUW', [player('Garen', 'ORDER', 'TOP', 'Moi')])).toEqual({ kind: 'notMine', champion: 'Garen' })
    expect(run('', [player('Garen', 'ORDER', 'TOP', 'Moi')])).toBeNull()
    expect(run('Moi#EUW', { httpStatus: 404 })).toBeNull()
    expect(run('Moi#EUW', [null, {}])).toBeNull()
  })
})

describe('cleanSettings', () => {
  it('garde le valide, remplace le reste', () => {
    expect(cleanSettings({ side: 'right', scale: 999, background: 'x' })).toEqual({ ...DEFAULT_SETTINGS, side: 'right', scale: 140 })
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS)
  })
  it('refuse la même touche deux fois', () => {
    expect(cleanSettings({ sheetKey: 'F10' })).toEqual(DEFAULT_SETTINGS)
  })
  it('garde les onglets dans leur ordre, jamais zéro onglet, mais accepte zéro bloc', () => {
    expect(cleanSettings({ sections: ['team', 'duel', 'x'] }).sections).toEqual(['duel', 'team'])
    expect(cleanSettings({ sections: [] }).sections).toEqual(DEFAULT_SETTINGS.sections)
    expect(cleanSettings({ blocks: [] }).blocks).toEqual([])
  })
  it('réglages de la version 0.2 : les pages d’avant ne cachent pas les nouveaux onglets', () => {
    expect(cleanSettings({ sections: ['keys', 'build'], vertical: 45, mini: true })).toEqual(DEFAULT_SETTINGS)
  })
  it('positions : dans l’écran, éléments connus seulement, vidables', () => {
    const moved = cleanSettings({ positions: { watch: { x: 2, y: 0.5 }, autre: { x: 0, y: 0 }, build: { x: 'a', y: 0 } } })
    expect(moved.positions).toEqual({ watch: { x: 1, y: 0.5 } })
    expect(cleanSettings({ scale: 90 }, moved).positions).toEqual(moved.positions)
    expect(cleanSettings({ positions: {} }, moved).positions).toEqual({})
  })
})
