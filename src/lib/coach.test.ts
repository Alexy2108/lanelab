import { describe, expect, it } from 'vitest'
import type { SheetRef } from '../data/app-types.ts'
import { goalForTag, isErrorTag, DEBRIEF_TAGS, GOALS, errorTagsFor } from '../data/coaching.ts'
import {
  currentSession, dayStart, debriefCount, goalStats, isOlderPatch, isTrap, personalBans, rollingWinrate, sincePatch,
  suggestGoals, tiltGuard, topErrors, trapAlert,
} from './coach.ts'
import { addGame, emptyState, liveGames, matchupKey, recordsByMatchup, setDebrief } from './state.ts'
import type { GameRecord, StoredState } from './state.ts'

const MIN = 60_000
const HOUR = 60 * MIN
/** Un samedi à 20 h, heure locale. */
const EVENING = new Date(2026, 11, 19, 20, 0, 0).getTime()

let seq = 0
function game(partial: Partial<GameRecord> & { win: boolean; ts: number }): GameRecord {
  seq++
  return { id: `g${String(seq).padStart(3, '0')}`, me: 'Katarina', enemies: { mid: 'Ahri' }, updatedAt: partial.ts, ...partial }
}
/** Parties de la plus récente à la plus ancienne, comme `liveGames`. */
const recentFirst = (games: GameRecord[]) => [...games].sort((a, b) => b.ts - a.ts)

describe('patchs', () => {
  it('compare des patchs au format joueur', () => {
    expect(isOlderPatch('26.23', '26.24')).toBe(true)
    expect(isOlderPatch('26.9', '26.10')).toBe(true)
    expect(isOlderPatch('25.24', '26.1')).toBe(true)
    expect(isOlderPatch('26.24', '26.24')).toBe(false)
    expect(isOlderPatch('27.1', '26.24')).toBe(false)
    expect(isOlderPatch(undefined, '26.24')).toBe(false)
    expect(isOlderPatch('26.24', null)).toBe(false)
  })
  it('« depuis ce patch » écarte les parties sans patch (d’avant)', () => {
    const games = [game({ win: true, ts: 3, patch: '26.24' }), game({ win: true, ts: 2, patch: '26.23' }), game({ win: false, ts: 1 })]
    expect(sincePatch(games, '26.24').map((g) => g.ts)).toEqual([3])
    expect(sincePatch(games, '26.23').map((g) => g.ts)).toEqual([3, 2])
  })
})

describe('contenu curé', () => {
  it('a des ids uniques, 10 à 16 erreurs, et un objectif pour chaque erreur', () => {
    const ids = DEBRIEF_TAGS.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    const errors = DEBRIEF_TAGS.filter((t) => !t.positive)
    expect(errors.length).toBeGreaterThanOrEqual(10)
    expect(DEBRIEF_TAGS.length).toBeLessThanOrEqual(16)
    for (const tag of errors) expect(goalForTag(tag.id), tag.id).toBeDefined()
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length)
    expect(errorTagsFor('mid').some((t) => t.id === 'roam-rate')).toBe(true)
    expect(errorTagsFor('adc').some((t) => t.id === 'roam-rate')).toBe(false)
    expect(isErrorTag('lane-gagnee')).toBe(false)
    expect(isErrorTag('inconnue')).toBe(true)
  })
  it('n’écrit ni tiret cadratin ni emoji', () => {
    const texts = [...DEBRIEF_TAGS.map((t) => t.label), ...GOALS.map((g) => g.text)]
    for (const text of texts) {
      expect(text).not.toMatch(/[—–]/)
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })
})

describe('erreurs récurrentes', () => {
  const debriefed = (tags: string[] | undefined, ts: number) => game({ win: false, ts, ...(tags && { tags }) })
  it('compte les erreurs des derniers débriefs, à partir de deux apparitions', () => {
    const games = recentFirst([
      debriefed(['recall', 'ulti-vide'], 10),
      debriefed(['recall', 'lane-gagnee'], 9),
      debriefed(undefined, 8),
      debriefed(['gank-sans-ward', 'ulti-vide'], 7),
      debriefed(['gank-sans-ward', 'recall'], 6),
      debriefed([], 5),
      debriefed(['tf-premier', 'lane-gagnee'], 4),
    ])
    const top = topErrors(games, isErrorTag)
    expect(top.of).toBe(6)
    expect(top.errors).toEqual([
      { tag: 'recall', count: 3 },
      { tag: 'ulti-vide', count: 2 },
      { tag: 'gank-sans-ward', count: 2 },
    ])
    expect(debriefCount(games)).toBe(6)
    // Fenêtre : seuls les 3 derniers débriefs comptent.
    expect(topErrors(games, isErrorTag, 3, 3)).toEqual({ errors: [{ tag: 'recall', count: 2 }, { tag: 'ulti-vide', count: 2 }], of: 3 })
    expect(topErrors([], isErrorTag)).toEqual({ errors: [], of: 0 })
  })
})

describe('objectifs', () => {
  it('compte les objectifs tenus parmi les réponses', () => {
    const games = [
      game({ win: true, ts: 1, goal: 'balise', goalKept: true }),
      game({ win: false, ts: 2, goal: 'balise', goalKept: false }),
      game({ win: true, ts: 3, goal: 'recall', goalKept: true }),
      game({ win: true, ts: 4, goal: 'recall' }),
      game({ win: true, ts: 5 }),
    ]
    expect(goalStats(games)).toEqual({
      answered: 3,
      kept: 2,
      byGoal: [
        { goal: 'balise', answered: 2, kept: 1 },
        { goal: 'recall', answered: 1, kept: 1 },
      ],
    })
  })
})

describe('objectifs suggérés', () => {
  it('suivent les erreurs du matchup, puis du champion, sans doublon', () => {
    const lane = { errors: [{ tag: 'avant-controle', count: 2 }], of: 3 }
    const champion = { errors: [{ tag: 'gank-sans-ward', count: 5 }, { tag: 'avant-controle', count: 4 }, { tag: 'recall', count: 3 }], of: 12 }
    const goalOf = (tag: string) => goalForTag(tag)?.id
    expect(suggestGoals([lane, champion], goalOf)).toEqual([
      { goal: 'attendre-controle', tag: 'avant-controle', count: 2, of: 3 },
      { goal: 'balise', tag: 'gank-sans-ward', count: 5, of: 12 },
      { goal: 'recall', tag: 'recall', count: 3, of: 12 },
    ])
    expect(suggestGoals([lane, champion], goalOf, 1)).toHaveLength(1)
    expect(suggestGoals([], goalOf)).toEqual([])
  })
})

describe('garde-fou anti-tilt', () => {
  it('la journée de jeu commence à 5 h', () => {
    expect(new Date(dayStart(EVENING)).getHours()).toBe(5)
    expect(new Date(dayStart(EVENING)).getDate()).toBe(19)
    const night = new Date(2026, 11, 20, 1, 30).getTime()
    expect(new Date(dayStart(night)).getDate()).toBe(19)
  })
  it('rien sans partie, ni après une seule défaite', () => {
    expect(tiltGuard([], EVENING)).toBeNull()
    expect(tiltGuard([game({ win: false, ts: EVENING - 5 * MIN })], EVENING)).toBeNull()
  })
  it('deux défaites de suite : pause de 30 minutes, avec la fin de la pause', () => {
    const last = game({ win: false, ts: EVENING - 10 * MIN })
    const games = recentFirst([game({ win: false, ts: EVENING - 50 * MIN }), last])
    expect(tiltGuard(games, EVENING)).toEqual({ kind: 'pause', key: `pause:${last.id}`, until: last.ts + 30 * MIN })
    // La pause est finie : plus rien à dire.
    expect(tiltGuard(games, last.ts + 31 * MIN)).toBeNull()
  })
  it('deux défaites séparées par plus de 2 h ne sont pas dans la même session', () => {
    const games = recentFirst([game({ win: false, ts: EVENING - 3 * HOUR }), game({ win: false, ts: EVENING - 5 * MIN })])
    expect(currentSession(games, EVENING)).toHaveLength(1)
    expect(tiltGuard(games, EVENING)).toBeNull()
  })
  it('une victoire entre deux défaites casse la série', () => {
    const games = recentFirst([game({ win: false, ts: EVENING - 90 * MIN }), game({ win: true, ts: EVENING - 50 * MIN }), game({ win: false, ts: EVENING - 5 * MIN })])
    expect(tiltGuard(games, EVENING)).toBeNull()
  })
  it('trois défaites dans la journée : stop pour aujourd’hui, même avec des victoires entre', () => {
    const last = game({ win: false, ts: EVENING - 5 * MIN })
    const games = recentFirst([
      game({ win: false, ts: EVENING - 9 * HOUR }),
      game({ win: true, ts: EVENING - 4 * HOUR }),
      game({ win: false, ts: EVENING - 3 * HOUR }),
      last,
    ])
    expect(tiltGuard(games, EVENING)).toEqual({ kind: 'stop', key: `stop:${last.id}`, losses: 3 })
    // Le lendemain matin, la journée a changé.
    expect(tiltGuard(games, EVENING + 12 * HOUR)).toBeNull()
  })
  it('les défaites de la veille avant 5 h comptent pour la veille', () => {
    const night = new Date(2026, 11, 20, 1, 0).getTime()
    const games = recentFirst([game({ win: false, ts: EVENING + 60 * MIN }), game({ win: false, ts: EVENING + 2 * HOUR }), game({ win: false, ts: night - 10 * MIN })])
    expect(tiltGuard(games, night)?.kind).toBe('stop')
  })
  it('rappel après 2 h 30 de session', () => {
    const first = game({ win: true, ts: EVENING - 2 * HOUR })
    const games = recentFirst([first, game({ win: true, ts: EVENING - 80 * MIN }), game({ win: false, ts: EVENING - 40 * MIN }), game({ win: true, ts: EVENING - 2 * MIN })])
    expect(tiltGuard(games, EVENING)).toEqual({ kind: 'long', key: `long:${first.id}`, minutes: 150 })
    expect(tiltGuard(games, EVENING - 10 * MIN)).toBeNull()
  })
})

describe('matchup piège', () => {
  const sheets: SheetRef[] = [
    { me: 'Katarina', enemy: 'Ahri', role: 'mid', difficulty: 4, verdict: '', patch: '26.24' },
    { me: 'Akali', enemy: 'Ahri', role: 'mid', difficulty: 2, verdict: '', patch: '26.24' },
    { me: 'Zed', enemy: 'Ahri', role: 'mid', difficulty: 4, verdict: '', patch: '26.24' },
  ]
  function stateWith(results: [string, boolean][]): StoredState {
    let s = emptyState()
    results.forEach(([me, win], i) => (s = addGame(s, { me, enemies: { mid: 'Ahri' }, win }, 1000 + i, `t${i}`)))
    return s
  }
  const records = (s: StoredState) => recordsByMatchup(liveGames(s))

  it('seuils : 3 parties, 2 défaites, moins de 40 %', () => {
    expect(isTrap({ wins: 0, losses: 2 })).toBe(false)
    expect(isTrap({ wins: 1, losses: 2 })).toBe(true)
    expect(isTrap({ wins: 2, losses: 3 })).toBe(false)
    expect(isTrap({ wins: 1, losses: 4 })).toBe(true)
    expect(isTrap(undefined)).toBe(false)
  })

  it('propose d’abord le champion qui gagne d’après mon bilan, puis la fiche plus facile', () => {
    const s = stateWith([['Katarina', false], ['Katarina', false], ['Katarina', true], ['Zed', true], ['Zed', true], ['Zed', false]])
    const alert = trapAlert({ me: 'Katarina', role: 'mid', enemy: 'Ahri', others: ['Katarina', 'Akali', 'Zed'], records: records(s), sheets })
    expect(alert?.record).toEqual({ wins: 1, losses: 2 })
    expect(alert?.alternatives).toEqual([
      { champion: 'Zed', record: { wins: 2, losses: 1 }, difficulty: 4 },
      { champion: 'Akali', difficulty: 2 },
    ])
  })

  it('pas d’alerte avec un bon bilan, et pas d’alternative qui fait pire', () => {
    const good = stateWith([['Katarina', true], ['Katarina', true], ['Katarina', false]])
    expect(trapAlert({ me: 'Katarina', role: 'mid', enemy: 'Ahri', others: ['Akali'], records: records(good), sheets })).toBeNull()
    const bad = stateWith([['Katarina', false], ['Katarina', false], ['Katarina', false], ['Akali', false], ['Akali', false]])
    expect(trapAlert({ me: 'Katarina', role: 'mid', enemy: 'Ahri', others: ['Akali', 'Zed'], records: records(bad), sheets })?.alternatives).toEqual([])
  })
})

describe('bans personnels', () => {
  const sheets: SheetRef[] = [
    { me: 'Katarina', enemy: 'Galio', role: 'mid', difficulty: 5, verdict: '', patch: '26.24' },
    { me: 'Katarina', enemy: 'Malzahar', role: 'mid', difficulty: 5, verdict: '', patch: '26.24' },
    { me: 'Akali', enemy: 'Lux', role: 'mid', difficulty: 5, verdict: '', patch: '26.24' },
  ]
  const records = new Map([
    [matchupKey('Katarina', 'mid', 'Syndra'), { wins: 0, losses: 3 }],
    [matchupKey('Katarina', 'mid', 'Lux'), { wins: 2, losses: 1 }],
    [matchupKey('Akali', 'mid', 'Syndra'), { wins: 0, losses: 5 }],
  ])
  const guideBans = [
    { champion: 'Galio', why: 'Son ultime annule tes roams.' },
    { champion: 'Vladimir', why: 'Il se soigne de tes trades.' },
  ]

  it('additionne guide, fiches « très dur » et bilan, avec la provenance', () => {
    const bans = personalBans({ champion: 'Katarina', guideBans, sheets, records })
    expect(bans.map((b) => b.champion)).toEqual(['Galio', 'Syndra', 'Vladimir'])
    expect(bans[0]!.sources.map((s) => s.kind)).toEqual(['guide', 'sheet'])
    expect(bans[1]!.sources).toEqual([{ kind: 'record', record: { wins: 0, losses: 3 } }])
    expect(bans[2]!.sources).toEqual([{ kind: 'guide', why: 'Il se soigne de tes trades.' }])
  })
  it('écarte les champions déjà pris et respecte la limite', () => {
    const bans = personalBans({ champion: 'Katarina', guideBans, sheets, records, exclude: ['Galio'], limit: 2 })
    expect(bans.map((b) => b.champion)).toEqual(['Syndra', 'Vladimir'])
  })
})

describe('courbe de progression', () => {
  it('winrate glissant sur 20 parties, à partir de la 5e', () => {
    const games = Array.from({ length: 25 }, (_, i) => game({ win: i % 2 === 0 || i >= 20, ts: 100 + i }))
    const points = rollingWinrate(recentFirst(games))
    expect(points).toHaveLength(21)
    expect(points[0]).toMatchObject({ n: 5, rate: 3 / 5, window: 5 })
    expect(points.find((p) => p.n === 20)).toMatchObject({ rate: 10 / 20, window: 20 })
    expect(points.at(-1)).toMatchObject({ n: 25, rate: 12 / 20, window: 20 })
    expect(rollingWinrate(games.slice(0, 4))).toEqual([])
  })
})

describe('débrief dans l’état', () => {
  it('les erreurs d’une partie débriefée se lisent dans le top', () => {
    let s = emptyState()
    for (let i = 0; i < 3; i++) {
      s = addGame(s, { me: 'Katarina', enemies: { mid: 'Ahri' }, win: false }, 100 + i, `d${i}`)
      s = setDebrief(s, `d${i}`, { tags: ['recall'] }, 200 + i)
    }
    expect(topErrors(liveGames(s), isErrorTag).errors).toEqual([{ tag: 'recall', count: 3 }])
  })
})
