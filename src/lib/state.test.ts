import { describe, expect, it } from 'vitest'
import {
  addGame, addNote, deleteNote, deleteRank, editNote, liveNotes, liveRanks, notedKeys, notesFor, rankAt, rankForGame, rankValue,
  restoreNote, restoreRank, setDebrief, setGoal, setRank, STATE_VERSION, countNew, deleteGame, emptyState, favoriteKeys, gameMatchupKeys, gamesForLane, gamesForMatchup,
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
    expect(countNew(once, parseImport(file)!)).toEqual({ games: 0, favorites: 0, cards: 0, reviews: 0, notes: 0, ranks: 0 })
    expect(countNew(emptyState(), parseImport(file)!)).toEqual({ games: 3, favorites: 1, cards: 0, reviews: 0, notes: 0, ranks: 0 })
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
    expect(s.version).toBe(2)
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

describe('version 2 : débrief, notes, rangs, objectif', () => {
  /** Un état tel qu'il est sur le téléphone du joueur avant cette version (format 1). */
  const PHONE_V1 = {
    version: 1,
    games: {
      g1: { id: 'g1', ts: 1000, me: 'Katarina', enemies: { mid: 'Ahri' }, win: true, updatedAt: 1000 },
      g2: { id: 'g2', ts: 2000, me: 'Twitch', enemies: { adc: 'Caitlyn', support: 'Leona' }, win: false, updatedAt: 2000 },
      g3: { id: 'g3', ts: 2500, me: 'Zed', enemies: { mid: 'Yasuo' }, win: false, updatedAt: 2600, deleted: true },
    },
    favorites: { [KA]: { on: true, updatedAt: 1500 }, 'Zed/mid/Yasuo': { on: false, updatedAt: 1700 } },
    recents: { [KA]: { ts: 1600, updatedAt: 1600 } },
    cards: { 'x:danger:Katarina/mid/Ahri': { box: 3, due: 9000, seen: 4, known: 3, updatedAt: 3000 } },
    reviews: { r1: { id: 'r1', ts: 2100, gameId: 'g2', answers: { 'fin-de-lane': 1 }, updatedAt: 2100 } },
  }

  it('migre un état du téléphone (format 1) sans rien perdre', () => {
    const s = migrate(JSON.parse(JSON.stringify(PHONE_V1)))
    expect(s.version).toBe(STATE_VERSION)
    expect(STATE_VERSION).toBe(2)
    const { version: _v, ...rest } = PHONE_V1
    expect({ ...s, version: 1 }).toEqual({ ...rest, version: 1, notes: {}, ranks: {}, goal: { id: null, updatedAt: 0 } })
    // Et la migration est stable : relire l'état migré ne change rien.
    expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('enregistre le patch et l’objectif avec la partie, puis le débrief', () => {
    let s = setGoal(emptyState(), 'balise', 10)
    s = addGame(s, { me: 'Katarina', enemies: { mid: 'Ahri' }, win: false, patch: '26.24', goal: s.goal.id }, 20, 'g')
    expect(s.games.g).toMatchObject({ patch: '26.24', goal: 'balise' })
    expect(s.games.g?.tags).toBeUndefined()
    s = setDebrief(s, 'g', { tags: ['gank-sans-ward', 'recall', 'recall'], note: '  Pas de balise à 3:10  ', goalKept: false }, 30)
    expect(s.games.g).toMatchObject({ tags: ['gank-sans-ward', 'recall'], note: 'Pas de balise à 3:10', goalKept: false, updatedAt: 30 })
    // Corriger le débrief : la note vide disparaît, la réponse à l'objectif aussi si elle est retirée.
    s = setDebrief(s, 'g', { tags: [], note: ' ' }, 40)
    expect(s.games.g).toEqual({ id: 'g', ts: 20, me: 'Katarina', enemies: { mid: 'Ahri' }, win: false, patch: '26.24', goal: 'balise', tags: [], updatedAt: 40 })
    // Sans objectif, « tenu » n'est pas gardé.
    const t = setDebrief(addGame(emptyState(), { me: 'Zed', enemies: {}, win: true }, 1, 'z'), 'z', { tags: [], goalKept: true }, 2)
    expect(t.games.z?.goalKept).toBeUndefined()
    expect(setDebrief(s, 'inconnue', { tags: [] }, 50)).toBe(s)
  })

  it('écrit, corrige, supprime et restaure une note', () => {
    let s = addNote(emptyState(), { key: KA, text: '  Elle garde le Charme pour mon E.  ', patch: '26.24' }, 100, 'n1')
    expect(s.notes.n1).toEqual({ id: 'n1', key: KA, text: 'Elle garde le Charme pour mon E.', ts: 100, patch: '26.24', updatedAt: 100 })
    expect(addNote(s, { key: KA, text: '   ' }, 110)).toBe(s)
    s = editNote(s, 'n1', 'Elle garde le Charme pour mon Shunpo.', 200)
    expect(s.notes.n1).toMatchObject({ ts: 100, updatedAt: 200, text: 'Elle garde le Charme pour mon Shunpo.' })
    expect(editNote(s, 'n1', 'Elle garde le Charme pour mon Shunpo.', 300)).toBe(s)
    s = addNote(s, { key: 'Zed/mid/Yasuo', text: 'Mur de vent sur mon Q.' }, 150, 'n2')
    expect(liveNotes(s).map((n) => n.id)).toEqual(['n2', 'n1'])
    expect(notesFor(s, [KA]).map((n) => n.id)).toEqual(['n1'])
    expect([...notedKeys(s)].sort()).toEqual([KA, 'Zed/mid/Yasuo'])
    s = deleteNote(s, 'n1', 400)
    expect(notesFor(s, [KA])).toEqual([])
    expect(notedKeys(s).has(KA)).toBe(false)
    s = restoreNote(s, 'n1', 500)
    expect(notesFor(s, [KA])[0]).toMatchObject({ id: 'n1', updatedAt: 500 })
    // Vider le texte d'une note la supprime.
    expect(editNote(s, 'n2', '', 600).notes.n2?.deleted).toBe(true)
  })

  it('note un rang, le remplace pour la même partie et calcule sa valeur', () => {
    let s = setRank(emptyState(), { tier: 'gold', div: 4, lp: 40, gameId: 'g1' }, 100, 'k1')
    s = setRank(s, { tier: 'gold', div: 4, lp: 61, gameId: 'g1' }, 200, 'autre')
    expect(Object.keys(s.ranks)).toEqual(['k1'])
    expect(rankForGame(s, 'g1')).toMatchObject({ lp: 61, ts: 100, updatedAt: 200 })
    s = setRank(s, { tier: 'master', div: 3, lp: 120 }, 300, 'k2')
    expect(s.ranks.k2).toMatchObject({ tier: 'master', div: 1, lp: 120 })
    expect(liveRanks(s).map((r) => r.id)).toEqual(['k1', 'k2'])
    expect(rankValue({ tier: 'iron', div: 4, lp: 0 })).toBe(0)
    expect(rankValue({ tier: 'gold', div: 4, lp: 61 })).toBe(1261)
    expect(rankValue({ tier: 'gold', div: 1, lp: 100 })).toBe(1600)
    expect(rankValue({ tier: 'master', div: 1, lp: 120 })).toBe(2920)
    expect(rankValue({ tier: 'challenger', div: 1, lp: 900 })).toBe(3700)
    expect(rankAt(0)).toEqual({ tier: 'iron', div: 4, lp: 0 })
    expect(rankAt(1261)).toEqual({ tier: 'gold', div: 4, lp: 61 })
    expect(rankAt(1500)).toEqual({ tier: 'gold', div: 1, lp: 0 })
    expect(rankAt(2920)).toEqual({ tier: 'master', div: 1, lp: 120 })
    for (const r of [{ tier: 'silver', div: 2, lp: 40 }, { tier: 'emerald', div: 1, lp: 99 }] as const) expect(rankValue(rankAt(rankValue(r)))).toBe(rankValue(r))
    s = deleteRank(s, 'k2', 400)
    expect(liveRanks(s)).toHaveLength(1)
    expect(restoreRank(s, 'k2', 500).ranks.k2?.deleted).toBeUndefined()
  })

  it('l’objectif est un registre : la dernière écriture gagne', () => {
    const a = setGoal(emptyState(), 'balise', 100)
    const b = setGoal(emptyState(), 'recall', 200)
    expect(mergeStates(a, b).goal).toEqual({ id: 'recall', updatedAt: 200 })
    expect(mergeStates(b, a).goal).toEqual({ id: 'recall', updatedAt: 200 })
    expect(setGoal(a, 'balise', 300)).toBe(a)
    expect(setGoal(a, null, 300).goal).toEqual({ id: null, updatedAt: 300 })
  })

  it('fusion pure, commutative et idempotente avec toutes les nouveautés', () => {
    let a = migrate(JSON.parse(JSON.stringify(PHONE_V1)))
    a = addNote(a, { key: KA, text: 'Note du téléphone' }, 5000, 'n1')
    a = setDebrief(a, 'g1', { tags: ['recall'] }, 5100)
    a = setRank(a, { tier: 'gold', div: 4, lp: 10 }, 5200, 'k1')
    let b = migrate(JSON.parse(JSON.stringify(PHONE_V1)))
    b = editNote(addNote(b, { key: KA, text: 'Note du PC' }, 5000, 'n2'), 'n2', 'Note du PC, corrigée', 6000)
    b = setDebrief(b, 'g1', { tags: ['ulti-vide'], note: 'Ultime trop tôt' }, 5300)
    b = setGoal(b, 'ulti', 5400)
    const frozenA = JSON.stringify(a)
    const m = mergeStates(a, b)
    expect(JSON.stringify(a)).toBe(frozenA)
    expect(m).toEqual(mergeStates(b, a))
    expect(mergeStates(m, a)).toEqual(m)
    expect(mergeStates(m, m)).toEqual(m)
    expect(m.games.g1).toMatchObject({ tags: ['ulti-vide'], note: 'Ultime trop tôt' })
    expect(Object.keys(m.notes).sort()).toEqual(['n1', 'n2'])
    expect(m.ranks.k1?.lp).toBe(10)
    expect(m.goal.id).toBe('ulti')
  })

  it('l’export et l’import portent tout, et le nettoyage jette ce qui est cassé', () => {
    let s = sample()
    s = addNote(s, { key: KA, text: 'Ma note', patch: '26.24' }, 100, 'n1')
    s = setDebrief(s, 'g1', { tags: ['recall'], note: 'court' }, 200)
    s = setRank(s, { tier: 'gold', div: 3, lp: 5, gameId: 'g1' }, 300, 'k1')
    s = setGoal(s, 'balise', 400)
    const back = parseImport(JSON.stringify(toExportFile(s, 1)))!
    expect(back).toEqual(s)
    expect(countNew(emptyState(), back)).toEqual({ games: 3, favorites: 1, cards: 0, reviews: 0, notes: 1, ranks: 1 })
    expect(parseImport(JSON.stringify({ notes: {} }))).toEqual(emptyState())
    const dirty = migrate({
      ...JSON.parse(JSON.stringify(s)),
      games: { x: { id: 'x', ts: 1, me: 'Zed', enemies: {}, win: true, patch: 'v26', tags: 'recall', note: 42, goal: '', goalKept: 'oui' } },
      notes: { a: { id: 'a', key: 'pas une clé', text: 'x', ts: 1 }, b: { id: 'b', key: KA, text: '   ', ts: 1 }, c: { id: 'c', key: KA, text: 'ok', ts: 1 } },
      ranks: { r: { id: 'r', ts: 1, tier: 'bois', div: 4, lp: 1 }, q: { id: 'q', ts: 1, tier: 'gold', div: 9, lp: 140 } },
      goal: { id: 42, updatedAt: 'hier' },
    })
    expect(dirty.games.x).toEqual({ id: 'x', ts: 1, me: 'Zed', enemies: {}, win: true, updatedAt: 1 })
    expect(Object.keys(dirty.notes)).toEqual(['c'])
    expect(dirty.ranks).toEqual({ q: { id: 'q', ts: 1, tier: 'gold', div: 1, lp: 100, updatedAt: 1 } })
    expect(dirty.goal).toEqual({ id: null, updatedAt: 0 })
  })
})
