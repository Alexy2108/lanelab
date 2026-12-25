import { describe, expect, it } from 'vitest'
import champions from '../data/game/champions.json'
import { MY_CHAMPIONS } from '../src/data/constants.ts'
import { detect, readPlayers } from './detect.ts'
import type { Known } from './detect.ts'
import { cleanSettings, DEFAULT_SETTINGS, nextView } from './types.ts'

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
    expect(cleanSettings({ side: 'right', scale: 999, vertical: 'x' })).toEqual({ ...DEFAULT_SETTINGS, side: 'right', scale: 140 })
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS)
  })
  it('refuse la même touche deux fois', () => {
    expect(cleanSettings({ toggleKey: 'F10' })).toEqual(DEFAULT_SETTINGS)
  })
  it('garde les pages dans leur ordre, jamais zéro page', () => {
    expect(cleanSettings({ sections: ['team', 'keys', 'x'] }).sections).toEqual(['keys', 'team'])
    expect(cleanSettings({ sections: [] }).sections).toEqual(DEFAULT_SETTINGS.sections)
  })
  it('anciens réglages : la touche « précédente » évite celles déjà prises', () => {
    expect(cleanSettings({ toggleKey: 'F8', nextKey: 'F10' })).toMatchObject({ toggleKey: 'F8', nextKey: 'F10', previousKey: 'F6' })
  })
  it('panneau, barre, rien', () => {
    expect([nextView('full', true), nextView('mini', true), nextView('hidden', true), nextView('full', false)]).toEqual(['mini', 'hidden', 'full', 'hidden'])
  })
})
