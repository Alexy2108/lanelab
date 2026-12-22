import { describe, expect, it } from 'vitest'
import type { SlimKit } from '../data/app-types.ts'
import { citedSpells, compileSpells, fullNames, kitNames, splitSpells, withKeys } from './spells.ts'

const kit = (id: string, passive: string, q: string, w: string, e: string, r: string): SlimKit => ({
  id,
  passive: { name: passive, description: '' },
  spells: (['Q', 'W', 'E', 'R'] as const).map((key, i) => ({ key, name: [q, w, e, r][i]!, cooldown: '10', description: '' })),
})
const JINX = kit('Jinx', 'Enthousiasme !', 'Flip flap !', 'Zap !', 'Pyromâcheurs !', 'Super roquette de la mort !')
const CAITLYN = kit('Caitlyn', 'Tir dans la tête', 'Pacificateur de Piltover', 'Piège-yordle', 'Filet de calibre 90', 'Tir chirurgical')
const SAMIRA = kit('Samira', 'Goût du risque', 'Panache', 'Tourbillon de lame', 'Charge sauvage', 'Gâchette infernale')
const ZIGGS = kit('Ziggs', 'Mèche courte', 'Bombe rebondissante', 'Charge explosive', 'Champ de mines Hextech', 'Méga bombe infernale')
const LUX = kit('Lux', 'Illumination', 'Entrave de lumière', 'Barrière prismatique', 'Anomalie radieuse', 'Éclat final')
const ORIANNA = kit('Orianna', 'Remontoir', 'Ordre : Attaque', 'Ordre\u00a0: Dissonance', 'Ordre\u00a0: Protection', 'Ordre : Onde de choc')
const HWEI = kit('Hwei', 'Signature du Visionnaire', 'Sujet\u00a0: Désastres', 'Sujet\u00a0: Sérénités', 'Sujet\u00a0: Tourments', 'Vision de désespoir')

const versus = (me: SlimKit, enemy: SlimKit, ignore: string[] = []) => compileSpells([...kitNames(me, 'me'), ...kitNames(enemy, 'enemy')], ignore)
const cited = (text: string, matcher: ReturnType<typeof compileSpells>) =>
  splitSpells(text, matcher).flatMap((s) => (typeof s === 'string' ? [] : [[s.label, s.name, s.side ?? '?'].join('|')]))

describe('splitSpells', () => {
  const lane = versus(JINX, CAITLYN)

  it('met la touche sur un nom complet, écrite ou non entre parenthèses', () => {
    expect(splitSpells('Filet de calibre 90 (E) utilisé : Zap !, puis recule.', lane)).toEqual([
      { key: 'E', label: 'E', name: 'Filet de calibre 90', side: 'enemy' },
      ' utilisé : ',
      { key: 'W', label: 'W', name: 'Zap !', side: 'me' },
      ', puis recule.',
    ])
  })

  it('reconnaît les raccourcis, les pluriels et les espaces insécables', () => {
    expect(cited('Son Filet parti, Zap\u00a0! et Pyromâcheurs devant elle.', lane)).toEqual(['E|Filet|enemy', 'W|Zap\u00a0!|me', 'E|Pyromâcheurs|me'])
    expect(cited('Garde ta Super roquette pour ses deux Piège-yordle.', lane)).toEqual(['R|Super roquette|me', 'W|Piège-yordle|enemy'])
  })

  it('garde ce qui suit la touche dans les parenthèses', () => {
    expect(splitSpells('Zap ! (W, 1 500 de portée) touche.', lane).slice(0, 2)).toEqual([
      { key: 'W', label: 'W', name: 'Zap !', side: 'me' },
      ' (1 500 de portée) touche.',
    ])
  })

  it("lit les touches seules et dit à qui elles sont d'après le possessif", () => {
    expect(cited('Ton E part, son Q aussi, puis R2.', lane)).toEqual(['E||me', 'Q||enemy', 'R2||?'])
    expect(cited("L'ADC et le DPS n'ont pas de touche.", lane)).toEqual([])
  })

  it('tranche un raccourci partagé par le possessif, sinon le laisse', () => {
    const m = versus(SAMIRA, ZIGGS)
    expect(cited('Ta Charge passe, sa Charge le repousse.', m)).toEqual(['E|Charge|me', 'W|Charge|enemy'])
    expect(splitSpells('Une Charge de trop.', m)).toEqual(['Une Charge de trop.'])
  })

  it('ne confond pas un sort avec un objet, une rune ou un sort d’invocateur', () => {
    const m = versus(SAMIRA, LUX, ['Barrière', 'Saut éclair'])
    expect(cited('Barrière pour encaisser, puis sa Barrière prismatique (W).', m)).toEqual(['W|Barrière prismatique|enemy'])
  })

  it('ne propose pas un raccourci commun à plusieurs sorts', () => {
    const names = kitNames(ORIANNA, 'enemy').map((n) => n.name)
    expect(names).not.toContain('Ordre')
    expect(names).not.toContain('Attaque')
    expect(cited('Hors de sa Dissonance.', versus(JINX, ORIANNA))).toEqual(['W|Dissonance|enemy'])
  })

  it('donne les deux touches des sorts de Hwei', () => {
    expect(cited('Champ de lave, puis Mâchoires chatoyantes (EE).', versus(JINX, HWEI))).toEqual(['QE|Champ de lave|enemy', 'EE|Mâchoires chatoyantes|enemy'])
  })

  it('ne change pas le texte : les morceaux remis bout à bout le redonnent', () => {
    const text = 'Filet parti : 16 s sans fuite, sauf Saut éclair.'
    expect(splitSpells(text, lane).map((s) => (typeof s === 'string' ? s : s.name)).join('')).toBe(text)
  })
})

describe('withKeys', () => {
  it('écrit la touche entre parenthèses, une seule fois', () => {
    expect(withKeys('Filet de calibre 90 (E) raté, puis Zap ! et ton Q.', versus(JINX, CAITLYN))).toBe('Filet de calibre 90 (E) raté, puis Zap ! (W) et ton Q.')
  })
})

describe('fullNames', () => {
  it('sépare les deux formes d’un sort', () => {
    expect(fullNames('Araignée explosive/Frénésie symbiotique')).toEqual(['Araignée explosive/Frénésie symbiotique', 'Araignée explosive', 'Frénésie symbiotique'])
  })
})

describe('citedSpells', () => {
  const kits = [JINX, CAITLYN, kit('Fiora', 'Danse', 'Fente', 'Riposte', 'Pas chassé', 'Grand défi'), kit('Ahri', 'Vol', 'Orbe', 'Feu follet', 'Charme', 'Assaut spirituel')]
  const nameOf = (id: string) => id
  it('garde un nom de plusieurs mots, et un mot seul si son champion est nommé', () => {
    const refs = citedSpells(['Riposte à un engage.', "Charme d'Ahri raté : avance.", 'Évite le Filet de calibre 90.'], kits, { skip: ['Jinx'], nameOf })
    expect(refs).toEqual([
      { name: 'Charme', key: 'E', champion: 'Ahri' },
      { name: 'Filet de calibre 90', key: 'E', champion: 'Caitlyn' },
    ])
  })
})
