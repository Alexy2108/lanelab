import { describe, expect, it } from 'vitest'
import { href, parseRoute, tabOf, toPath } from './routes.ts'
import type { Route } from './routes.ts'

describe('routes', () => {
  const cases: [Route, string][] = [
    [{ name: 'home' }, '/'],
    [{ name: 'sheet', me: 'Katarina', enemy: 'Ahri' }, '/m/Katarina/Ahri'],
    [{ name: 'bot', me: 'Twitch', adc: 'Caitlyn', sup: 'Leona' }, '/bot/Twitch?adc=Caitlyn&sup=Leona'],
    [{ name: 'bot', me: 'Twitch', sup: 'Leona' }, '/bot/Twitch?sup=Leona'],
    [{ name: 'bot', me: 'Twitch' }, '/bot/Twitch'],
    [{ name: 'game' }, '/game'],
    [{ name: 'game', me: 'Katarina', mid: 'Ahri' }, '/game/m/Katarina/Ahri'],
    [{ name: 'game', me: 'Twitch', adc: 'Caitlyn', sup: 'Leona' }, '/game/bot/Twitch?adc=Caitlyn&sup=Leona'],
    [{ name: 'champions' }, '/champions'],
    [{ name: 'champion', id: 'Zed' }, '/champions/Zed'],
    [{ name: 'learn' }, '/learn'],
    [{ name: 'lesson', id: 'gestion-de-vague' }, '/learn/lesson/gestion-de-vague'],
    [{ name: 'draft' }, '/learn/draft'],
    [{ name: 'postgame' }, '/learn/postgame'],
    [{ name: 'quiz' }, '/quiz'],
    [{ name: 'quizSession', deck: 'champion:Katarina' }, '/quiz/session?deck=champion%3AKatarina'],
    [{ name: 'stats' }, '/stats'],
    [{ name: 'settings' }, '/settings'],
  ]
  it.each(cases)('aller-retour %j', (route, path) => {
    expect(toPath(route)).toBe(path)
    expect(parseRoute(`#${path}`)).toEqual(route)
    expect(href(route)).toBe(`#${path}`)
  })

  it('traite un hash vide comme l’accueil', () => {
    expect(parseRoute('')).toEqual({ name: 'home' })
    expect(parseRoute('#')).toEqual({ name: 'home' })
    expect(parseRoute('#/')).toEqual({ name: 'home' })
  })
  it('renvoie notFound pour un chemin inconnu ou incomplet', () => {
    expect(parseRoute('#/nimp')).toEqual({ name: 'notFound', path: '/nimp' })
    expect(parseRoute('#/m/Katarina').name).toBe('notFound')
    expect(parseRoute('#/game/m/Katarina').name).toBe('notFound')
    expect(parseRoute('#/learn/lesson').name).toBe('notFound')
  })
  it('ne plante pas sur un encodage cassé', () => {
    expect(parseRoute('#/champions/%E0%A4%A')).toEqual({ name: 'champion', id: '%E0%A4%A' })
  })
  it('donne une session « tout » sans paramètre', () => {
    expect(parseRoute('#/quiz/session')).toEqual({ name: 'quizSession', deck: 'all' })
  })
  it('associe chaque route à son onglet', () => {
    expect(tabOf({ name: 'bot', me: 'Twitch' })).toBe('matchups')
    expect(tabOf({ name: 'lesson', id: 'x' })).toBe('learn')
    expect(tabOf({ name: 'settings' })).toBeNull()
    expect(tabOf({ name: 'game' })).toBeNull()
  })
})
