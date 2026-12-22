import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeGuide, makeKit, makeLesson, makeMatchup } from '../src/test/fixtures.ts'
import { build, EMPTY_CONTENT, filterDrafts, latestPatch, normaliseMatchups, readContent, run, scanSpellIcons, slimKit } from './build-data.ts'
import type { Content } from './build-data.ts'
import type { Otp } from '../src/data/schema.ts'

const content = (over: Partial<Content> = {}): Content => ({ ...EMPTY_CONTENT, ...over })

describe('slimKit', () => {
  it('garde les noms, cooldowns et descriptions, retire le reste', () => {
    const slim = slimKit(makeKit('Ahri'))
    expect(slim).toEqual({
      id: 'Ahri',
      attackRange: 550,
      passive: { name: 'Vol essentiel', description: 'Ahri se soigne en tuant des sbires.' },
      spells: [
        { key: 'Q', name: "Orbe d'illusion", cooldown: '7', description: 'Lance puis rappelle son orbe.' },
        { key: 'W', name: 'Lucioles', cooldown: '9/8/7/6/5', description: 'Trois lucioles ciblent les ennemis proches.' },
        { key: 'E', name: 'Charme', cooldown: '12', description: 'Charme le premier ennemi touché.' },
        { key: 'R', name: 'Assaut spirituel', cooldown: '140/120/100', description: 'Trois dashs.' },
      ],
    })
  })
})

describe('icônes de sorts', () => {
  it('signale les touches qui ont une icône, dans chaque kit embarqué', () => {
    const icons = new Map([['Ahri', 'PQWER'], ['Katarina', 'QE']])
    expect(slimKit(makeKit('Ahri'), 'PQWER').icons).toBe('PQWER')
    expect(slimKit(makeKit('Ahri')).icons).toBeUndefined()
    const { bundles, index } = build(content({ kits: [makeKit('Ahri'), makeKit('Katarina')], matchups: [makeMatchup()] }), { drafts: true, spellIcons: icons })
    const kata = bundles.find((b) => b.id === 'Katarina')!
    expect(kata.kits.Ahri!.icons).toBe('PQWER')
    expect(kata.kits.Katarina!.icons).toBe('QE')
    // Rien dans l'index chargé au démarrage.
    expect(JSON.stringify(index)).not.toContain('PQWER')
  })
})

describe('règles d’OTP', () => {
  const otp: Otp = {
    schema: 1, id: 'Katarina', patch: '26.24', facts: ['Contre Ahri, esquiver Charme décide de la lane.'], players: [], rules: [],
  }
  it('accompagnent le guide de leur champion, et leurs sorts cités montrent leur touche', () => {
    const all = content({ kits: [makeKit('Ahri'), makeKit('Katarina')], guides: [makeGuide()], otp: [otp] })
    const kata = build(all, { drafts: true }).bundles.find((b) => b.id === 'Katarina')!
    expect(kata.otp).toEqual(otp)
    expect(kata.refs).toContainEqual({ name: 'Charme', key: 'E', champion: 'Ahri' })
    // Sans guide, les règles renvoient à des builds inconnus : elles ne partent pas.
    expect(build({ ...all, guides: [] }, { drafts: true }).bundles.find((b) => b.id === 'Katarina')?.otp ?? null).toBeNull()
  })
})

describe('filterDrafts', () => {
  const c = content({
    guides: [makeGuide({ draft: true }), makeGuide({ id: 'Zed' })],
    matchups: [makeMatchup({ draft: true }), makeMatchup({ enemy: 'Zed' })],
    lessons: [makeLesson({ draft: true })],
  })
  it('garde tout quand les brouillons sont inclus', () => {
    expect(filterDrafts(c, true)).toBe(c)
  })
  it('retire les contenus draft sinon', () => {
    const f = filterDrafts(c, false)
    expect(f.guides.map((g) => g.id)).toEqual(['Zed'])
    expect(f.matchups.map((m) => m.enemy)).toEqual(['Zed'])
    expect(f.lessons).toEqual([])
  })
})

describe('normaliseMatchups', () => {
  it('dédoublonne, ignore les champions inconnus et trie par champion, rôle, adversaire', () => {
    const list = normaliseMatchups([
      makeMatchup({ me: 'Twitch', role: 'support', enemy: 'Leona' }),
      makeMatchup({ me: 'Twitch', role: 'adc', enemy: 'Caitlyn' }),
      makeMatchup({ enemy: 'Zed' }),
      makeMatchup({ enemy: 'Ahri' }),
      makeMatchup({ enemy: 'Ahri', verdict: 'Doublon qui doit être ignoré par le build.' }),
      makeMatchup({ me: 'Garen', enemy: 'Darius' }),
    ])
    expect(list.map((m) => `${m.me}/${m.role}/${m.enemy}`)).toEqual([
      'Katarina/mid/Ahri', 'Katarina/mid/Zed', 'Twitch/adc/Caitlyn', 'Twitch/support/Leona',
    ])
    expect(list[0]!.verdict).toMatch(/^Skill matchup/)
  })
})

describe('latestPatch', () => {
  it('compare les patchs numériquement', () => {
    expect(latestPatch(['26.9', '26.24', '26.10'])).toBe('26.24')
    expect(latestPatch([])).toBeNull()
  })
})

describe('build', () => {
  const full = content({
    champions: { version: '16.24.1', patch: '26.24', champions: [{ id: 'Ahri', name: 'Ahri', tags: ['Mage'] }] },
    kits: [makeKit('Ahri'), makeKit('Katarina'), makeKit('Garen')],
    guides: [makeGuide()],
    matchups: [makeMatchup(), makeMatchup({ enemy: 'Zed', draft: true })],
    lessons: [makeLesson({ category: 'macro', id: 'b', title: 'B' }), makeLesson({ id: 'a', title: 'A' })],
  })

  it('produit un lot par champion joué, même sans contenu', () => {
    const { bundles, index } = build(EMPTY_CONTENT, { drafts: true })
    expect(bundles.map((b) => b.id)).toEqual(['Katarina', 'Akali', 'Zed', 'Twitch', 'Samira', 'Jinx'])
    expect(bundles.every((b) => b.guide === null && b.sheets.length === 0 && b.stats === null)).toBe(true)
    expect(index.sheets).toEqual([])
    expect(index.pools).toBeNull()
    expect(index.runes).toBeNull()
    expect(index.patch).toBeNull()
    expect(index.images).toEqual({ champions: [], items: [], runes: [], summoners: [] })
  })

  it("remplit l'index et n'embarque que les kits utiles au lot", () => {
    const { index, bundles, game, learn } = build(full, { drafts: true })
    expect(index.patch).toBe('26.24')
    expect(index.ddragon).toBe('16.24.1')
    expect(index.sheets).toEqual([
      { me: 'Katarina', enemy: 'Ahri', role: 'mid', difficulty: 3, verdict: makeMatchup().verdict, patch: '26.24' },
      { me: 'Katarina', enemy: 'Zed', role: 'mid', difficulty: 3, verdict: makeMatchup().verdict, patch: '26.24', draft: true },
    ])
    expect(index.guides).toEqual([
      { id: 'Katarina', role: 'mid', patch: '26.24', tagline: makeGuide().tagline, bans: makeGuide().draft_advice.bans },
    ])
    expect(index.lessons.map((l) => l.id)).toEqual(['a', 'b'])
    expect(index.lessons[0]!.quiz).toBe(1)
    const kata = bundles.find((b) => b.id === 'Katarina')!
    expect(Object.keys(kata.kits).sort()).toEqual(['Ahri', 'Katarina'])
    expect(kata.guide?.id).toBe('Katarina')
    expect(Object.keys(game.kits)).toEqual(['Ahri', 'Garen', 'Katarina'])
    expect(learn.lessons).toHaveLength(2)
  })

  it("range les leçons par catégorie, puis dans l'ordre d'apprentissage, puis par titre", () => {
    const lessons = [
      makeLesson({ id: 'sans-ordre', title: 'A sans ordre' }),
      makeLesson({ id: 'deuxieme', title: 'Z deuxième', order: 20 }),
      makeLesson({ id: 'macro', title: 'A macro', category: 'macro', order: 1 }),
      makeLesson({ id: 'premiere', title: 'Y première', order: 10 }),
    ]
    const { index, learn } = build(content({ lessons }), { drafts: true })
    expect(index.lessons.map((l) => l.id)).toEqual(['premiere', 'deuxieme', 'sans-ordre', 'macro'])
    expect(learn.lessons.map((l) => l.id)).toEqual(['premiere', 'deuxieme', 'sans-ordre', 'macro'])
  })

  it('exclut les brouillons en production', () => {
    const { index, bundles } = build(full, { drafts: false })
    expect(index.drafts).toBe(false)
    expect(index.sheets.map((s) => s.enemy)).toEqual(['Ahri'])
    expect(bundles.find((b) => b.id === 'Katarina')!.sheets).toHaveLength(1)
  })

  it('déduit le patch du contenu quand la liste des champions manque', () => {
    const { index } = build(content({ matchups: [makeMatchup({ patch: '26.9' }), makeMatchup({ enemy: 'Zed', patch: '26.12' })] }), { drafts: true })
    expect(index.patch).toBe('26.12')
  })
})

describe('readContent et run', () => {
  const dirs: string[] = []
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'lanelab-'))
    dirs.push(d)
    return d
  }
  const write = (file: string, value: unknown) => {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  }
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })

  it('liste les icônes de sorts présentes, par champion et dans l’ordre des touches', () => {
    const img = join(tmp(), 'img')
    for (const f of ['Ahri-R.webp', 'Ahri-P.webp', 'Ahri-Q.webp', 'Kaisa-E.webp', 'Kaisa-E.png', 'Vide-Q.webp', 'sans-touche.webp']) write(join(img, 'spells', f), f.startsWith('Vide') ? '' : 'webp')
    expect([...scanSpellIcons(img)]).toEqual([['Ahri', 'PQR'], ['Kaisa', 'E']])
    expect(scanSpellIcons(join(tmp(), 'rien')).size).toBe(0)
  })

  it('ne plante pas sur un dossier vide', () => {
    const { content: c, skipped } = readContent(join(tmp(), 'data'))
    expect(c).toEqual(EMPTY_CONTENT)
    expect(skipped).toEqual([])
  })

  it('ignore les fichiers illisibles ou invalides et garde les autres', () => {
    const root = tmp()
    const data = join(root, 'data')
    write(join(data, 'matchups', 'Katarina', 'Ahri.json'), makeMatchup())
    write(join(data, 'matchups', 'Katarina', 'Zed.json'), '{ "schema": 1, "me": "Kat')
    write(join(data, 'matchups', 'Katarina', 'Yasuo.json'), { ...makeMatchup({ enemy: 'Yasuo' }), keys: ['une seule consigne ne suffit pas'] })
    write(join(data, 'game', 'kits', 'Ahri.json'), makeKit('Ahri'))
    write(join(data, 'game', 'items.json'), { version: '16.24.1', items: [] })
    const { content: c, skipped } = readContent(data)
    expect(c.matchups.map((m) => m.enemy)).toEqual(['Ahri'])
    expect(c.kits.map((k) => k.id)).toEqual(['Ahri'])
    expect(c.items).toBeNull()
    expect(skipped.map((s) => s.file.split('/').pop()).sort()).toEqual(['Yasuo.json', 'Zed.json', 'items.json'])
  })

  it('écrit les sorties, ne réécrit pas ce qui est identique et supprime les fichiers périmés', () => {
    const root = tmp()
    write(join(root, 'data', 'matchups', 'Katarina', 'Ahri.json'), makeMatchup({ draft: true }))
    write(join(root, 'src', 'generated', 'champions', 'Ancien.json'), {})
    write(join(root, 'public', 'img', 'champions', 'Ahri.webp'), 'webp')
    write(join(root, 'public', 'img', 'items', '3157.webp'), 'webp')
    // Ancien format : jamais annoncé à l'app, qui ne demande que des .webp.
    write(join(root, 'public', 'img', 'champions', 'Zed.png'), 'png')

    const first = run({ root, prod: false, quiet: true })
    expect(first.written).toBeGreaterThan(0)
    expect(readdirSync(join(root, 'src', 'generated', 'champions')).sort()).toEqual(
      ['Akali.json', 'Jinx.json', 'Katarina.json', 'Samira.json', 'Twitch.json', 'Zed.json'],
    )
    expect(readdirSync(join(root, 'public', 'data')).sort()).toEqual(['champions', 'game.json', 'index.json', 'learn.json'])
    const index = JSON.parse(readFileSync(join(root, 'src', 'generated', 'index.json'), 'utf8'))
    expect(index.sheets).toHaveLength(1)
    expect(index.images).toEqual({ champions: ['Ahri'], items: [3157], runes: [], summoners: [] })

    expect(run({ root, prod: false, quiet: true }).written).toBe(0)

    const prod = run({ root, prod: true, drafts: false, quiet: true })
    expect(prod.output.index.sheets).toEqual([])
    expect(prod.written).toBeGreaterThan(0)
  })

  it('peut lire le contenu dans un autre dossier que <root>/data', () => {
    const root = tmp()
    const elsewhere = join(tmp(), 'contenu')
    write(join(root, 'data', 'matchups', 'Katarina', 'Ahri.json'), makeMatchup())
    write(join(elsewhere, 'matchups', 'Katarina', 'Yasuo.json'), makeMatchup({ enemy: 'Yasuo' }))
    const { output } = run({ root, prod: false, quiet: true, dataDir: elsewhere })
    expect(output.index.sheets.map((s) => s.enemy)).toEqual(['Yasuo'])
  })
})
