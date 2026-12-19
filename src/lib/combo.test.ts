import { describe, expect, it } from 'vitest'
import { parseCombo, parseStep } from './combo.ts'

describe('combos', () => {
  it('reconnaît sorts, relances, autos, invocateurs, objets et déplacements', () => {
    const isItem = (name: string) => name === 'Pistolame Hextech'
    expect(parseCombo('E1 → E2 → Q (dague du Q) → autos alignées → Embrasement → R (retour)', isItem)).toEqual([
      { kind: 'spell', key: 'E', recast: '1' },
      { kind: 'spell', key: 'E', recast: '2' },
      { kind: 'spell', key: 'Q', note: 'dague du Q' },
      { kind: 'auto', many: true, note: 'alignées' },
      { kind: 'summoner', id: 'ignite' },
      { kind: 'spell', key: 'R', note: 'retour' },
    ])
    expect(parseCombo('R1 (par-dessus un ennemi) -> Pistolame Hextech > Flash', isItem)).toEqual([
      { kind: 'spell', key: 'R', recast: '1', note: 'par-dessus un ennemi' },
      { kind: 'item', name: 'Pistolame Hextech' },
      { kind: 'summoner', id: 'flash' },
    ])
  })

  it('laisse en clair ce qui n’est pas une touche', () => {
    expect(parseStep('sors du cercle')).toEqual({ kind: 'move', text: 'sors du cercle' })
    expect(parseStep('dague du W')).toEqual({ kind: 'move', text: 'dague du W' })
    expect(parseStep('Reste sur place')).toEqual({ kind: 'move', text: 'Reste sur place' })
    expect(parseStep('auto renforcée')).toEqual({ kind: 'auto', many: false, note: 'renforcée' })
    expect(parseStep('Q')).toEqual({ kind: 'spell', key: 'Q' })
    expect(parseStep('Qiyana')).toEqual({ kind: 'move', text: 'Qiyana' })
    expect(parseStep('Saut éclair')).toEqual({ kind: 'summoner', id: 'flash' })
    expect(parseStep('Flashback')).toEqual({ kind: 'move', text: 'Flashback' })
  })
})
