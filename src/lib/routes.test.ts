import { describe, expect, it } from 'vitest'
import { href, parseRoute, tabOf, toPath, transitionKind } from './routes.ts'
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
    [{ name: 'build', me: 'Zed' }, '/build/Zed'],
    [{ name: 'build', me: 'Jinx', vs: ['Ashe', 'Leona', 'Ornn'], lane: 'Ashe', sup: 'Leona' }, '/build/Jinx?vs=Ashe%2CLeona%2COrnn&lane=Ashe&sup=Leona'],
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

describe('transitionKind', () => {
  const home: Route = { name: 'home' }
  const sheet: Route = { name: 'sheet', me: 'Katarina', enemy: 'Ahri' }
  const game: Route = { name: 'game', me: 'Katarina', mid: 'Ahri' }

  it('glisse dans le sens de la barre entre deux onglets', () => {
    expect(transitionKind(home, { name: 'quiz' }, true)).toBe('tab-next')
    expect(transitionKind({ name: 'stats' }, { name: 'learn' }, true)).toBe('tab-prev')
    // Retour du navigateur d'un onglet à l'autre : même mouvement qu'un toucher sur l'onglet.
    expect(transitionKind({ name: 'quiz' }, home, false)).toBe('tab-prev')
  })
  it('entre dans un détail par la droite et en ressort au retour', () => {
    expect(transitionKind(home, sheet, true)).toBe('forward')
    expect(transitionKind(sheet, home, false)).toBe('back')
    expect(transitionKind({ name: 'learn' }, { name: 'lesson', id: 'gestion-de-vague' }, true)).toBe('forward')
    expect(transitionKind(home, { name: 'settings' }, true)).toBe('forward')
    expect(transitionKind({ name: 'settings' }, home, false)).toBe('back')
  })
  it('toucher un onglet depuis un détail est un changement d’onglet', () => {
    expect(transitionKind(sheet, { name: 'stats' }, true)).toBe('tab-next')
    expect(transitionKind({ name: 'quizSession', deck: 'all' }, home, true)).toBe('tab-prev')
  })
  it('le mode en game monte puis redescend', () => {
    expect(transitionKind(sheet, game, true)).toBe('rise')
    expect(transitionKind(game, sheet, false)).toBe('sink')
    expect(transitionKind(game, home, false)).toBe('sink')
  })
})
