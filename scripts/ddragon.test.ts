import { describe, expect, it } from 'vitest'
import { ItemList, Kit, RuneList, SummonerList } from '../src/data/schema.ts'
import {
  itemKind, latestVersion, patchFromVersion, runeIcons, spellIcons, stripHtml, toChampionList, toItemList, toKit,
  toRuneList, toSummonerList, urls,
} from './ddragon.ts'
import type { DdChampionDetail, DdItem, DdItemFile, DdRuneTree, DdSummonerFile } from './ddragon.ts'

describe('versions', () => {
  it('convertit la version Data Dragon en patch joueur', () => {
    expect(patchFromVersion('16.24.1')).toBe('26.24')
    expect(patchFromVersion('17.1.1')).toBe('27.1')
    expect(() => patchFromVersion('latest')).toThrow()
  })
  it('prend la première version de la liste', () => {
    expect(latestVersion(['16.24.1', '16.23.1', 'lolpatch_7.20'])).toBe('16.24.1')
    expect(() => latestVersion({})).toThrow()
    expect(() => latestVersion(['lolpatch_7.20'])).toThrow()
  })
  it('construit les URL attendues', () => {
    expect(urls.champion('16.24.1', 'Ahri')).toBe('https://ddragon.leagueoflegends.com/cdn/16.24.1/data/fr_FR/champion/Ahri.json')
    expect(urls.itemImage('16.24.1', 3157)).toBe('https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/3157.png')
    expect(urls.runeImage('perk-images/Styles/Domination/Electrocute/Electrocute.png')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/Domination/Electrocute/Electrocute.png',
    )
  })
})

describe('stripHtml', () => {
  it('retire les balises et normalise les espaces sans changer le texte', () => {
    expect(stripHtml('Ahri lance son orbe.<br><br>Il inflige des <font color="#99FF99">dégâts magiques</font>  à l\'aller.')).toBe(
      "Ahri lance son orbe. Il inflige des dégâts magiques à l'aller.",
    )
    expect(stripHtml('Vitesse&nbsp;: +10&nbsp;% &amp; plus')).toBe('Vitesse : +10 % & plus')
    expect(stripHtml(undefined)).toBe('')
  })
})

const ahri: DdChampionDetail = {
  id: 'Ahri',
  key: '103',
  name: 'Ahri',
  title: 'Renarde à neuf queues',
  tags: ['Mage', 'Assassin'],
  partype: 'Mana',
  stats: { attackrange: 550, movespeed: 330 },
  passive: { name: 'Vol essentiel', description: "Après avoir tué 9 sbires, Ahri se soigne.<br>Elle se soigne aussi lors d'un <b>takedown</b>." },
  spells: [
    { id: 'AhriQ', name: "Orbe d'illusion", description: 'Ahri envoie puis rappelle son orbe.', cooldownBurn: '7', costBurn: '55/65/75/85/95', rangeBurn: '970', maxrank: 5 },
    { id: 'AhriW', name: 'Lucioles', description: 'Ahri gagne un bonus de vitesse.', cooldownBurn: '9/8/7/6/5', costBurn: '30', rangeBurn: '700', maxrank: 5 },
    { id: 'AhriE', name: 'Charme', description: 'Ahri envoie un baiser qui <span class="x">charme</span> un ennemi.', cooldownBurn: '12', costBurn: '60', rangeBurn: '975', maxrank: 5 },
    { id: 'AhriR', name: 'Assaut spirituel', description: 'Ahri se rue en avant.', cooldownBurn: '140/120/100', costBurn: '100', rangeBurn: '450', maxrank: 3 },
  ],
}

describe('icônes de sorts', () => {
  const withImages: DdChampionDetail = {
    ...ahri,
    passive: { ...ahri.passive, image: { full: 'Ahri_SoulEater2.png' } },
    spells: ahri.spells!.map((s) => ({ ...s, image: { full: `${s.id}.png` } })),
  }

  it('liste le passif et les quatre sorts, nommés par touche', () => {
    expect(spellIcons('16.24.1', withImages)).toEqual([
      { id: 'Ahri-P', url: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/passive/Ahri_SoulEater2.png' },
      { id: 'Ahri-Q', url: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/AhriQ.png' },
      { id: 'Ahri-W', url: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/AhriW.png' },
      { id: 'Ahri-E', url: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/AhriE.png' },
      { id: 'Ahri-R', url: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/AhriR.png' },
    ])
  })

  it("ignore un sort sans nom d'image", () => {
    expect(spellIcons('16.24.1', ahri)).toEqual([])
    const partial = { ...withImages, passive: { name: 'Vol essentiel' } }
    expect(spellIcons('16.24.1', partial).map((j) => j.id)).toEqual(['Ahri-Q', 'Ahri-W', 'Ahri-E', 'Ahri-R'])
  })
})

describe('champions et kits', () => {
  it('liste les champions triés par id', () => {
    const list = toChampionList('16.24.1', {
      data: {
        MonkeyKing: { id: 'MonkeyKing', name: 'Wukong', tags: ['Fighter', 'Tank'] },
        Ahri: { id: 'Ahri', name: 'Ahri', tags: ['Mage', 'Assassin'] },
      },
    })
    expect(list).toEqual({
      version: '16.24.1',
      patch: '26.24',
      champions: [
        { id: 'Ahri', name: 'Ahri', tags: ['Mage', 'Assassin'] },
        { id: 'MonkeyKing', name: 'Wukong', tags: ['Fighter', 'Tank'] },
      ],
    })
  })

  it('produit un kit conforme au schéma et aux fichiers écrits à la main', () => {
    const kit = toKit(ahri)
    expect(Kit.safeParse(kit).success).toBe(true)
    expect(Object.keys(kit)).toEqual(['id', 'name', 'title', 'tags', 'resource', 'attackRange', 'moveSpeed', 'passive', 'spells'])
    expect(kit.passive.description).toBe("Après avoir tué 9 sbires, Ahri se soigne. Elle se soigne aussi lors d'un takedown.")
    expect(kit.spells.map((s) => s.key).join('')).toBe('QWER')
    expect(kit.spells[2]).toEqual({
      key: 'E', id: 'AhriE', name: 'Charme', description: 'Ahri envoie un baiser qui charme un ennemi.',
      cooldown: '12', cost: '60', range: '975', maxRank: 5,
    })
    expect(kit.spells[3]!.cooldown).toBe('140/120/100')
    expect(kit.spells[3]!.maxRank).toBe(3)
  })

  it('omet les champs optionnels absents et refuse un kit incomplet', () => {
    const kit = toKit({ ...ahri, partype: '', stats: {}, spells: ahri.spells!.map(({ costBurn: _c, rangeBurn: _r, ...s }) => s) })
    expect('resource' in kit).toBe(false)
    expect('attackRange' in kit).toBe(false)
    expect('cost' in kit.spells[0]!).toBe(false)
    expect(Kit.safeParse(kit).success).toBe(true)
    expect(() => toKit({ ...ahri, spells: ahri.spells!.slice(0, 3) })).toThrow(/4 sorts/)
  })
})

const item = (over: Partial<DdItem>): DdItem => ({
  name: 'Objet', gold: { total: 1000, purchasable: true }, tags: [], maps: { '11': true, '12': true }, ...over,
})

describe('objets', () => {
  it('classe les objets', () => {
    expect(itemKind(item({ name: 'Potion de soin', gold: { total: 50, purchasable: true }, tags: ['Healing', 'Consumable'] }))).toBe('consumable')
    expect(itemKind(item({ name: 'Chaussures de sorcier', from: ['1001'], tags: ['Boots', 'MagicPenetration'] }))).toBe('boots')
    expect(itemKind(item({ name: 'Bottes', into: ['3020'], gold: { total: 300, purchasable: true }, tags: ['Boots'] }))).toBe('boots')
    expect(itemKind(item({ name: 'Lame de Doran', gold: { total: 450, purchasable: true }, tags: ['Health', 'Damage', 'Lane'] }))).toBe('starter')
    expect(itemKind(item({ name: 'Épée longue', into: ['3072'], gold: { total: 350, purchasable: true }, tags: ['Damage'] }))).toBe('component')
    expect(itemKind(item({ name: 'Sablier de Zhonya', from: ['3191', '1058'], gold: { total: 3250, purchasable: true }, depth: 3 }))).toBe('legendary')
    expect(itemKind(item({ name: 'Gemme stellaire', from: ['1026'], into: ['3089'], gold: { total: 1100, purchasable: true } }))).toBe('component')
  })

  it('garde les objets achetables de la Faille, sans doublon', () => {
    const file: DdItemFile = {
      data: {
        '3157': item({ name: 'Sablier de Zhonya', from: ['3191'], gold: { total: 3250, purchasable: true } }),
        '223157': item({ name: 'Sablier de Zhonya', from: ['3191'], gold: { total: 3250, purchasable: true }, maps: { '11': false, '30': true } }),
        '1055': item({ name: 'Lame de Doran', gold: { total: 450, purchasable: true }, tags: ['Lane'] }),
        '7000': item({ name: 'Objet de Ornn', requiredAlly: 'Ornn' }),
        '3600': item({ name: 'Objet de Kalista', requiredChampion: 'Kalista' }),
        '3901': item({ name: 'Objet hors boutique', inStore: false }),
        '3902': item({ name: 'Objet non achetable', gold: { total: 0, purchasable: false } }),
        '4000': item({ name: 'Sablier de Zhonya' }),
        '2003': item({ name: '<rarityGeneric>Potion de soin</rarityGeneric>', gold: { total: 50, purchasable: true }, tags: ['Consumable'] }),
      },
    }
    expect(toItemList('16.24.1', file)).toEqual({
      version: '16.24.1',
      items: [
        { id: 1055, name: 'Lame de Doran', gold: 450, kind: 'starter' },
        { id: 2003, name: 'Potion de soin', gold: 50, kind: 'consumable' },
        { id: 3157, name: 'Sablier de Zhonya', gold: 3250, kind: 'legendary' },
      ],
    })
  })

  it('produit une liste conforme au schéma', () => {
    const data = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [String(1000 + i), item({ name: `Objet ${i}` })]))
    expect(ItemList.safeParse(toItemList('16.24.1', { data })).success).toBe(true)
  })
})

const tree = (id: number, key: string, name: string): DdRuneTree => ({
  id, key, name, icon: `perk-images/Styles/${id}_${key}.png`,
  slots: [0, 1, 2, 3].map((row) => ({
    runes: [0, 1, 2].map((col) => ({
      id: id + row * 10 + col + 1, key: `${key}${row}${col}`, name: `${name} ${row}-${col}`, icon: `perk-images/Styles/${key}/${row}${col}.png`,
    })),
  })),
})

describe('runes', () => {
  const trees = [tree(8100, 'Domination', 'Domination'), tree(8300, 'Inspiration', 'Inspiration'), tree(8000, 'Precision', 'Précision'), tree(8400, 'Resolve', 'Volonté'), tree(8200, 'Sorcery', 'Sorcellerie')]
  it('garde les arbres, leurs lignes et les fragments fournis', () => {
    const shards = [['A1', 'A2'], ['B1', 'B2'], ['C1', 'C2']]
    const list = toRuneList('16.24.1', trees, shards)
    expect(RuneList.safeParse(list).success).toBe(true)
    expect(list.trees.map((t) => t.name)).toEqual(['Domination', 'Inspiration', 'Précision', 'Volonté', 'Sorcellerie'])
    expect(list.trees[0]!.slots[0]![0]).toEqual({ id: 8101, key: 'Domination00', name: 'Domination 0-0' })
    expect(list.shards).toBe(shards)
    expect(RuneList.safeParse(toRuneList('16.24.1', trees)).success).toBe(true)
  })
  it('liste les icônes des arbres et des runes', () => {
    const icons = runeIcons(trees)
    expect(icons).toHaveLength(5 * 13)
    expect(icons[0]).toEqual({ id: 8100, icon: 'perk-images/Styles/8100_Domination.png' })
    expect(icons[1]).toEqual({ id: 8101, icon: 'perk-images/Styles/Domination/00.png' })
  })
})

describe("sorts d'invocateur", () => {
  it('garde les neuf sorts connus avec leur clé Lanelab', () => {
    const names: Record<string, string> = {
      SummonerBarrier: 'Barrière', SummonerBoost: 'Purge', SummonerDot: 'Embrasement', SummonerExhaust: 'Fatigue',
      SummonerFlash: 'Saut éclair', SummonerHaste: 'Fantôme', SummonerHeal: 'Soins', SummonerSmite: 'Châtiment', SummonerTeleport: 'Téléportation',
    }
    const file: DdSummonerFile = {
      data: {
        ...Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { id, name, cooldown: [id === 'SummonerFlash' ? 300 : 180], modes: ['CLASSIC'] }])),
        SummonerSnowball: { id: 'SummonerSnowball', name: 'Marque', cooldown: [80], modes: ['ARAM'] },
        SummonerMana: { id: 'SummonerMana', name: 'Clarté', cooldown: [240], modes: ['ARAM'] },
      },
    }
    const list = toSummonerList('16.24.1', file)
    expect(SummonerList.safeParse(list).success).toBe(true)
    expect(list.summoners.map((s) => s.key)).toEqual(['flash', 'ignite', 'teleport', 'barrier', 'exhaust', 'cleanse', 'heal', 'ghost', 'smite'])
    expect(list.summoners[0]).toEqual({ key: 'flash', id: 'SummonerFlash', name: 'Saut éclair', cooldown: 300 })
  })
})
