import { describe, expect, it } from 'vitest'
import { de, formatClock, formatCooldown, formatDay, formatPercent, formatRate, formatRecord, runeVariant, typo } from './format.ts'

const NBSP = ' '
const NBH = '‑'

describe('typo', () => {
  it('colle la ponctuation double au mot qui précède', () => {
    expect(typo('Tu fais quoi ?')).toBe(`Tu fais quoi${NBSP}?`)
    expect(typo('Skill matchup : tout se joue ici !')).toBe(`Skill matchup${NBSP}: tout se joue ici${NBSP}!`)
    expect(typo('Sur 11 568 games, 1 %.')).toBe(`Sur 11${NBSP}568 games, 1${NBSP}%.`)
    expect(typo('« Victoire » ; ensuite')).toBe(`«${NBSP}Victoire${NBSP}»${NBSP}; ensuite`)
  })

  it('garde les inversions sur une seule ligne', () => {
    expect(typo('Pourquoi est-il si fort ?')).toBe(`Pourquoi est${NBH}il si fort${NBSP}?`)
    expect(typo('Que va-t-elle faire')).toBe(`Que va${NBH}t${NBH}elle faire`)
    expect(typo('Qu’est-ce que tu veux')).toBe(`Qu’est${NBH}ce que tu veux`)
  })

  it('ne touche pas aux mots composés ordinaires ni aux textes sans ponctuation double', () => {
    expect(typo('Flamme-ombre')).toBe('Flamme-ombre')
    expect(typo('Sous-tour')).toBe('Sous-tour')
    expect(typo('all-in au niveau 6')).toBe('all-in au niveau 6')
    expect(typo('Q → E → W')).toBe('Q → E → W')
  })
})

describe('formats', () => {
  it('écrit les nombres à la française', () => {
    expect(formatPercent(53.24)).toBe(`53,2${NBSP}%`)
    expect(formatRate(0.5)).toBe(`50${NBSP}%`)
    expect(formatRate(null)).toBe('–')
    expect(formatRecord({ wins: 3, losses: 1 })).toBe(`3V${NBSP}1D`)
  })

  it('écrit les cooldowns et les durées', () => {
    expect(formatCooldown('12')).toBe(`12${NBSP}s`)
    expect(formatCooldown('9/8/7/6/5')).toBe(`9 / 8 / 7 / 6 / 5${NBSP}s`)
    expect(formatCooldown(undefined)).toBeNull()
    // sorts à charges : Data Dragon ne donne que le délai entre deux lancers
    expect(formatCooldown('0')).toBeNull()
    expect(formatCooldown('0.5')).toBeNull()
    expect(formatCooldown('2/1.5/1')).toBeNull()
    expect(formatCooldown('3/2/1')).toBe(`3 / 2 / 1${NBSP}s`)
    expect(formatClock(875)).toBe('14:35')
  })

  it('écrit les dates relatives', () => {
    const now = new Date(2026, 11, 16, 21, 0).getTime()
    expect(formatDay(new Date(2026, 11, 16, 9, 5).getTime(), now)).toBe("aujourd'hui 09:05")
    expect(formatDay(new Date(2026, 11, 15, 23, 0).getTime(), now)).toBe('hier')
    expect(formatDay(new Date(2026, 11, 13, 12, 0).getTime(), now)).toBe('il y a 3 jours')
  })

  it('élide « de » devant une voyelle', () => {
    expect(de('Ahri')).toBe("d'Ahri")
    expect(de('Zed')).toBe('de Zed')
    expect(de('Yasuo')).toBe('de Yasuo')
  })
})

describe('runeVariant', () => {
  it('ne répète pas la rune principale', () => {
    const variant = (name: string, keystone = 'Tempo mortel') => runeVariant({ name, keystone })
    expect(variant('Tempo mortel, Sorcellerie')).toBe('Sorcellerie')
    expect(variant('Tempo mortel (Domination)')).toBe('Domination')
    expect(variant('Conquérant Volonté', 'Conquérant')).toBe('Volonté')
    expect(variant('Tempo mortel')).toBe('')
    expect(variant('Page défensive')).toBe('Page défensive')
  })
})
