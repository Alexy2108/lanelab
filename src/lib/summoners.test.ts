import { describe, expect, it } from 'vitest'
import {
  adjustTimer, baseCooldown, chatText, clearTimer, COSMIC_INSIGHT_SUMMONER_HASTE, defaultTimers, effectiveCooldown,
  FALLBACK_COOLDOWNS, gameTimeAt, IONIAN_BOOTS_SUMMONER_HASTE, isDone, isSoon, parseClock, progress, pruneFinished,
  readyGameTime, remainingSec, reviveTimers, rowHaste, setClock, setHaste, setSpell, startTimer,
} from './summoners.ts'

const T0 = 1_700_000_000_000

describe('cooldowns', () => {
  it('applique la formule base × 100 / (100 + hâte)', () => {
    expect(effectiveCooldown(300, 0)).toBe(300)
    expect(effectiveCooldown(300, 10)).toBeCloseTo(272.727, 3)
    expect(effectiveCooldown(300, 18)).toBeCloseTo(254.237, 3)
    expect(effectiveCooldown(300, 28)).toBeCloseTo(234.375, 3)
    expect(effectiveCooldown(300, -5)).toBe(300)
  })
  it('cumule bottes et rune', () => {
    expect(rowHaste({ boots: false, cosmic: false })).toBe(0)
    expect(rowHaste({ boots: true, cosmic: false })).toBe(IONIAN_BOOTS_SUMMONER_HASTE)
    expect(rowHaste({ boots: true, cosmic: true })).toBe(IONIAN_BOOTS_SUMMONER_HASTE + COSMIC_INSIGHT_SUMMONER_HASTE)
  })
  it('préfère les données du patch aux valeurs de secours', () => {
    expect(baseCooldown('flash')).toBe(FALLBACK_COOLDOWNS.flash)
    expect(baseCooldown('teleport', [{ key: 'teleport', cooldown: 360 }])).toBe(360)
    expect(baseCooldown('heal', [{ key: 'teleport', cooldown: 360 }])).toBe(FALLBACK_COOLDOWNS.heal)
  })
})

describe('chronos', () => {
  it('démarre avec les sorts par défaut de chaque rôle', () => {
    const s = defaultTimers()
    expect(s.rows.top.spells).toEqual(['flash', 'teleport'])
    expect(s.rows.jungle.spells).toEqual(['flash', 'smite'])
    expect(s.rows.mid.spells).toEqual(['flash', 'ignite'])
    expect(s.rows.adc.spells).toEqual(['flash', 'barrier'])
    expect(s.rows.support.spells[0]).toBe('flash')
    expect(s.timers).toEqual({})
  })
  it('lance un chrono depuis le cooldown, hâte de la ligne comprise', () => {
    let s = startTimer(defaultTimers(), 'mid', 0, 300, T0)
    expect(s.timers['mid:0']).toEqual({ startedAt: T0, endsAt: T0 + 300_000, total: 300 })
    s = setHaste(s, 'adc', { boots: true })
    s = startTimer(s, 'adc', 0, 300, T0)
    expect(remainingSec(s.timers['adc:0']!, T0)).toBe(273)
    s = setHaste(s, 'adc', { cosmic: true })
    s = startTimer(s, 'adc', 0, 300, T0)
    expect(remainingSec(s.timers['adc:0']!, T0)).toBe(235)
  })
  it('compte à rebours, arrondi vers le haut, jamais négatif', () => {
    const t = startTimer(defaultTimers(), 'top', 0, 300, T0).timers['top:0']!
    expect(remainingSec(t, T0 + 1)).toBe(300)
    expect(remainingSec(t, T0 + 1000)).toBe(299)
    expect(remainingSec(t, T0 + 299_500)).toBe(1)
    expect(remainingSec(t, T0 + 300_000)).toBe(0)
    expect(remainingSec(t, T0 + 999_000)).toBe(0)
    expect(isDone(t, T0 + 299_999)).toBe(false)
    expect(isDone(t, T0 + 300_000)).toBe(true)
    expect(progress(t, T0)).toBe(0)
    expect(progress(t, T0 + 150_000)).toBe(0.5)
    expect(progress(t, T0 + 400_000)).toBe(1)
  })
  it('signale un sort bientôt de retour : 30 dernières secondes, ou dernier quart pour un sort court', () => {
    const flash = startTimer(defaultTimers(), 'mid', 0, 300, T0).timers['mid:0']!
    expect(isSoon(flash, T0)).toBe(false)
    expect(isSoon(flash, T0 + 269_000)).toBe(false)
    expect(isSoon(flash, T0 + 270_000)).toBe(true)
    expect(isSoon(flash, T0 + 299_999)).toBe(true)
    // Terminé : ce n'est plus « bientôt », c'est « dispo ».
    expect(isSoon(flash, T0 + 300_000)).toBe(false)
    const smite = startTimer(defaultTimers(), 'jungle', 1, 15, T0).timers['jungle:1']!
    expect(isSoon(smite, T0 + 5_000)).toBe(false)
    expect(isSoon(smite, T0 + 12_000)).toBe(true)
  })
  it('retire 10 secondes sans passer sous zéro', () => {
    let s = startTimer(defaultTimers(), 'mid', 1, 180, T0)
    s = adjustTimer(s, 'mid:1', -10, T0 + 5000)
    expect(remainingSec(s.timers['mid:1']!, T0 + 5000)).toBe(165)
    s = adjustTimer(s, 'mid:1', -500, T0 + 6000)
    expect(s.timers['mid:1']!.endsAt).toBe(T0 + 6000)
    expect(isDone(s.timers['mid:1']!, T0 + 6000)).toBe(true)
    expect(adjustTimer(s, 'top:0', -10, T0)).toBe(s)
  })
  it('remet à zéro et nettoie les chronos terminés', () => {
    let s = startTimer(defaultTimers(), 'mid', 0, 10, T0)
    s = startTimer(s, 'top', 0, 300, T0)
    expect(pruneFinished(s, T0 + 12_000)).toBe(s)
    const pruned = pruneFinished(s, T0 + 18_000)
    expect(Object.keys(pruned.timers)).toEqual(['top:0'])
    expect(clearTimer(pruned, 'top:0').timers).toEqual({})
    expect(clearTimer(pruned, 'adc:1')).toBe(pruned)
  })
  it('change un sort, échange si besoin, et arrête les chronos de la ligne', () => {
    let s = startTimer(defaultTimers(), 'support', 1, 180, T0)
    s = setSpell(s, 'support', 1, 'exhaust')
    expect(s.rows.support.spells).toEqual(['flash', 'exhaust'])
    expect(s.timers['support:1']).toBeUndefined()
    s = setSpell(s, 'support', 0, 'exhaust')
    expect(s.rows.support.spells).toEqual(['exhaust', 'flash'])
  })
})

describe('horloge de la partie', () => {
  it('donne le temps de jeu auquel le sort revient', () => {
    let s = setClock(defaultTimers(), 9 * 60 + 35, T0)
    s = startTimer(s, 'mid', 0, 300, T0)
    expect(readyGameTime(s.timers['mid:0']!, s.clock!)).toBe(14 * 60 + 35)
    expect(gameTimeAt(s.clock!, T0 + 60_000)).toBe(10 * 60 + 35)
    // horloge réglée après le départ du chrono : même résultat
    const later = setClock(s, 10 * 60 + 35, T0 + 60_000)
    expect(readyGameTime(later.timers['mid:0']!, later.clock!)).toBe(14 * 60 + 35)
  })
  it('produit le texte pour le chat', () => {
    expect(chatText('mid', 'flash', 14 * 60 + 35)).toBe('mid flash 14:35')
    expect(chatText('jungle', 'smite', 65)).toBe('jgl smite 1:05')
    expect(chatText('support', 'teleport', 20 * 60)).toBe('sup tp 20:00')
  })
  it('lit les saisies usuelles', () => {
    expect(parseClock('14:35')).toBe(875)
    expect(parseClock('1435')).toBe(875)
    expect(parseClock('14 35')).toBe(875)
    expect(parseClock('14.35')).toBe(875)
    expect(parseClock('935')).toBe(575)
    expect(parseClock('14')).toBe(840)
    expect(parseClock('0:05')).toBe(5)
    expect(parseClock('14:75')).toBeNull()
    expect(parseClock('abc')).toBeNull()
    expect(parseClock('')).toBeNull()
  })
})

describe('reviveTimers', () => {
  it('retrouve un état sauvegardé', () => {
    let s = setClock(defaultTimers(), 120, T0)
    s = setSpell(s, 'support', 1, 'exhaust')
    s = setHaste(s, 'top', { boots: true })
    s = startTimer(s, 'top', 1, 300, T0)
    expect(reviveTimers(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
  it('retombe sur les valeurs par défaut pour tout ce qui est invalide', () => {
    expect(reviveTimers(null)).toEqual(defaultTimers())
    expect(reviveTimers('x')).toEqual(defaultTimers())
    const s = reviveTimers({
      rows: { mid: { spells: ['flash', 'flash'], boots: 'oui' }, top: { spells: ['ghost', 'nimp'] } },
      timers: { 'mid:0': { startedAt: 'x' }, 'adc:1': { startedAt: 1, endsAt: 2, total: 3 } },
      clock: { at: 'x' },
    })
    expect(s.rows.mid).toEqual({ spells: ['flash', 'ignite'], boots: false, cosmic: false })
    expect(s.rows.top.spells).toEqual(['flash', 'teleport'])
    expect(s.timers).toEqual({ 'adc:1': { startedAt: 1, endsAt: 2, total: 3 } })
    expect(s.clock).toBeNull()
  })
})
