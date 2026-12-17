import { describe, expect, it } from 'vitest'
import {
  addGame, countNew, deleteGame, emptyState, favoriteKeys, gameMatchupKeys, gamesForLane, gamesForMatchup,
  isFavorite, liveGames, matchupKey, mergeStates, migrate, parseImport, parseMatchupKey, recentKeys,
  recordsByChampion, recordsByMatchup, restoreGame, saveReview, deleteReview, restoreReview, liveReviews, setCard, tally,
  toExportFile, toggleFavorite, touchRecent, winrate,
} from './state.ts'
import type { StoredState } from './state.ts'

const KA = matchupKey('Katarina', 'mid', 'Ahri')

function sample(): StoredState {
  let s = emptyState()
  s = addGame(s, { me: 'Katarina', enemies: { mid: 'Ahri' }, win: true }, 1000, 'g1')
  s = addGame(s, { me: 'Katarina', enemies: { mid: 'Ahri' }, win: false }, 2000, 'g2')
  s = addGame(s, { me: 'Twitch', enemies: { adc: 'Caitlyn', support: 'Leona' }, win: true }, 3000, 'g3')
  s = toggleFavorite(s, KA, 1500)
  s = touchRecent(s, KA, 1600)
  return s
}

describe('clés de matchup', () => {
  it('fait l’aller-retour', () => {
    expect(KA).toBe('Katarina/mid/Ahri')
    expect(parseMatchupKey(KA)).toEqual({ me: 'Katarina', role: 'mid', enemy: 'Ahri' })
    expect(parseMatchupKey('Katarina/top/Ahri')).toBeNull()
    expect(parseMatchupKey('n’importe quoi')).toBeNull()
  })
  it('une partie de botlane concerne deux matchups', () => {
    expect(gameMatchupKeys({ me: 'Twitch', enemies: { adc: 'Caitlyn', support: 'Leona' } })).toEqual([
      'Twitch/adc/Caitlyn', 'Twitch/support/Leona',
    ])
  })
})

describe('actions', () => {
  it('enregistre une partie avec id, date et updatedAt', () => {
    const s = addGame(emptyState(), { me: 'Zed', enemies: { mid: 'Yasuo' }, win: true }, 42, 'x')
    expect(s.games.x).toEqual({ id: 'x', ts: 42, me: 'Zed', enemies: { mid: 'Yasuo' }, win: true, updatedAt: 42 })
    expect(Object.keys(addGame(s, { me: 'Zed', enemies: {}, win: false }, 43).games)).toHaveLength(2)
  })
  it('supprime par pierre tombale et sait restaurer', () => {
    const s = deleteGame(sample(), 'g1', 5000)
    expect(s.games.g1).toMatchObject({ deleted: true, updatedAt: 5000 })
    expect(liveGames(s).map((g) => g.id)).toEqual(['g3', 'g2'])
    expect(deleteGame(s, 'g1', 6000)).toBe(s)
    expect(deleteGame(s, 'inconnu', 6000)).toBe(s)
    const back = restoreGame(s, 'g1', 7000)
    expect(back.games.g1).toEqual({ id: 'g1', ts: 1000, me: 'Katarina', enemies: { mid: 'Ahri' }, win: true, updatedAt: 7000 })
  })
  it('bascule un favori sans jamais retirer la clé', () => {
    let s = sample()
    expect(isFavorite(s, KA)).toBe(true)
    s = toggleFavorite(s, KA, 9000)
    expect(s.favorites[KA]).toEqual({ on: false, updatedAt: 9000 })
    expect(favoriteKeys(s)).toEqual([])
  })
  it('garde les fiches récentes dans l’ordre', () => {
    let s = sample()
    s = touchRecent(s, 'Zed/mid/Yasuo', 1700)
    s = touchRecent(s, KA, 1800)
    expect(recentKeys(s)).toEqual([KA, 'Zed/mid/Yasuo'])
    expect(recentKeys(s, 1)).toEqual([KA])
  })
  it('enregistre et supprime un bilan', () => {
    let s = saveReview(emptyState(), { answers: { vague: 1 }, gameId: 'g1' }, 10, 'r1')
    expect(liveReviews(s)).toEqual([{ id: 'r1', ts: 10, answers: { vague: 1 }, gameId: 'g1', updatedAt: 10 }])
    s = deleteReview(s, 'r1', 20)
    expect(liveReviews(s)).toEqual([])
    expect(s.reviews.r1?.deleted).toBe(true)
    s = restoreReview(s, 'r1', 30)
    expect(liveReviews(s)).toEqual([{ id: 'r1', ts: 10, answers: { vague: 1 }, gameId: 'g1', updatedAt: 30 }])
    expect(restoreReview(s, 'r1', 40)).toBe(s)
  })
})

describe('lectures', () => {
  const games = liveGames(sample())
  it('calcule les bilans par matchup et par champion', () => {
    const byMatchup = recordsByMatchup(games)
    expect(byMatchup.get(KA)).toEqual({ wins: 1, losses: 1 })
    expect(byMatchup.get('Twitch/adc/Caitlyn')).toEqual({ wins: 1, losses: 0 })
    expect(byMatchup.get('Twitch/support/Leona')).toEqual({ wins: 1, losses: 0 })
    expect(recordsByChampion(games).get('Katarina')).toEqual({ wins: 1, losses: 1 })
    expect(tally(games)).toEqual({ wins: 2, losses: 1 })
    expect(winrate({ wins: 1, losses: 3 })).toBe(0.25)
    expect(winrate({ wins: 0, losses: 0 })).toBeNull()
  })
  it('retrouve les parties d’un matchup ou d’une lane', () => {
    expect(gamesForMatchup(games, KA).map((g) => g.id)).toEqual(['g2', 'g1'])
    expect(gamesForLane(games, 'Twitch', { adc: 'Caitlyn', support: 'Leona' }).map((g) => g.id)).toEqual(['g3'])
    expect(gamesForLane(games, 'Twitch', { adc: 'Caitlyn' }).map((g) => g.id)).toEqual(['g3'])
    expect(gamesForLane(games, 'Twitch', { adc: 'Jinx' })).toEqual([])
  })
})

describe('mergeStates', () => {
  it('est idempotent et commutatif', () => {
    const a = sample()
    let b = deleteGame(a, 'g2', 9000)
    b = addGame(b, { me: 'Zed', enemies: { mid: 'Syndra' }, win: false }, 9500, 'g4')
    b = toggleFavorite(b, KA, 9600)
    expect(mergeStates(a, a)).toEqual(a)
    expect(mergeStates(a, b)).toEqual(mergeStates(b, a))
    expect(mergeStates(mergeStates(a, b), b)).toEqual(mergeStates(a, b))
  })
  it('garde la dernière écriture de chaque enregistrement, suppressions comprises', () => {
    const base = sample()
    const phone = deleteGame(base, 'g1', 5000)
    const pc = addGame(toggleFavorite(base, 'Zed/mid/Yasuo', 5500), { me: 'Zed', enemies: { mid: 'Yasuo' }, win: true }, 6000, 'g9')
    const merged = mergeStates(phone, pc)
    expect(merged.games.g1?.deleted).toBe(true)
    expect(Object.keys(merged.games).sort()).toEqual(['g1', 'g2', 'g3', 'g9'])
    expect(liveGames(merged).map((g) => g.id)).toEqual(['g9', 'g3', 'g2'])
    expect(isFavorite(merged, KA)).toBe(true)
    expect(isFavorite(merged, 'Zed/mid/Yasuo')).toBe(true)
  })
  it('une suppression plus ancienne ne gagne pas contre une restauration plus récente', () => {
    const base = sample()
    const deleted = deleteGame(base, 'g1', 5000)
    const restored = restoreGame(deleted, 'g1', 6000)
    expect(mergeStates(deleted, restored).games.g1?.deleted).toBeUndefined()
    expect(mergeStates(restored, deleted).games.g1?.deleted).toBeUndefined()
  })
  it('départage deux écritures au même instant de façon déterministe', () => {
    const a = toggleFavorite(emptyState(), KA, 100)
    const b: StoredState = { ...emptyState(), favorites: { [KA]: { on: false, updatedAt: 100 } } }
    expect(mergeStates(a, b)).toEqual(mergeStates(b, a))
  })
  it('fusionne la progression du quiz carte par carte', () => {
    const a = setCard(emptyState(), 'c1', { box: 2, due: 10, seen: 1, known: 1, updatedAt: 10 })
    const b = setCard(setCard(emptyState(), 'c1', { box: 1, due: 20, seen: 2, known: 1, updatedAt: 20 }), 'c2', { box: 3, due: 5, seen: 3, known: 3, updatedAt: 5 })
    const m = mergeStates(a, b)
    expect(m.cards.c1?.box).toBe(1)
    expect(m.cards.c2?.box).toBe(3)
  })
  it('importer deux fois le même fichier ne crée aucun doublon', () => {
    const file = JSON.stringify(toExportFile(sample(), 123))
    const once = mergeStates(emptyState(), parseImport(file)!)
    const twice = mergeStates(once, parseImport(file)!)
    expect(twice).toEqual(once)
    expect(liveGames(twice)).toHaveLength(3)
    expect(countNew(once, parseImport(file)!)).toEqual({ games: 0, favorites: 0, cards: 0, reviews: 0 })
    expect(countNew(emptyState(), parseImport(file)!)).toEqual({ games: 3, favorites: 1, cards: 0, reviews: 0 })
  })
})

describe('migrate', () => {
  it('renvoie un état vide pour une valeur illisible', () => {
    for (const raw of [null, undefined, 'x', 12, [], { games: 'oups' }]) expect(migrate(raw)).toEqual(emptyState())
  })
  it('conserve un état courant et jette les enregistrements cassés', () => {
    const s = sample()
    expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(s)
    const dirty = {
      ...s,
      games: { ...s.games, bad: { id: 'bad', me: 'Zed' }, g7: { id: 'g7', ts: 7, me: 'Zed', enemies: { mid: 'Ahri', top: 'Garen' }, win: true } },
      favorites: { ...s.favorites, x: { on: 'yes' } },
      cards: { c: { box: 9, due: 1, updatedAt: 1 }, d: { box: 2, due: 1, updatedAt: 1 } },
    }
    const clean = migrate(dirty)
    expect(Object.keys(clean.games).sort()).toEqual(['g1', 'g2', 'g3', 'g7'])
    expect(clean.games.g7).toEqual({ id: 'g7', ts: 7, me: 'Zed', enemies: { mid: 'Ahri' }, win: true, updatedAt: 7 })
    expect(Object.keys(clean.favorites)).toEqual([KA])
    expect(clean.cards).toEqual({ d: { box: 2, due: 1, seen: 1, known: 0, updatedAt: 1 } })
  })
  it('convertit le format 0 (tableaux) en maps horodatées', () => {
    const v0 = {
      games: [{ id: 'a', ts: 5, me: 'Zed', enemies: { mid: 'Ahri' }, win: false }],
      favorites: [KA],
    }
    const s = migrate(v0, 777)
    expect(s.version).toBe(1)
    expect(s.games.a).toEqual({ id: 'a', ts: 5, me: 'Zed', enemies: { mid: 'Ahri' }, win: false, updatedAt: 5 })
    expect(s.favorites[KA]).toEqual({ on: true, updatedAt: 777 })
  })
  it('lit ce qu’il comprend d’une version plus récente', () => {
    const future = { ...sample(), version: 7, nouveaute: { a: 1 } }
    expect(liveGames(migrate(future))).toHaveLength(3)
  })
})

describe('parseImport', () => {
  it('accepte un fichier d’export ou un état brut, refuse le reste', () => {
    const s = sample()
    expect(parseImport(JSON.stringify(toExportFile(s, 1)))).toEqual(s)
    expect(parseImport(JSON.stringify(s))).toEqual(s)
    expect(parseImport('pas du json')).toBeNull()
    expect(parseImport('{"foo": 1}')).toBeNull()
    expect(parseImport('[1,2]')).toBeNull()
  })
})
