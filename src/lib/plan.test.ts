import { describe, expect, it } from 'vitest'
import { EXCLUSIVE_ITEMS, MY_CHAMPIONS } from '../data/constants.ts'
import type { Draft, Guide, Matchup, Otp, Situation } from '../data/schema.ts'
import { detect, ENEMY_SITUATIONS, PLAN_ITEMS, planBase, planBuild } from './plan.ts'
import type { Plan } from './plan.ts'

// Les règles et les guides sont du contenu : on teste le moteur avec les vrais fichiers, que le validateur a vérifiés.
const files = import.meta.glob(['../../data/{guides,otp,learn}/*.json', '../../data/matchups/{Samira,Katarina}/*.json'], { eager: true, import: 'default' })
const read = <T>(path: string): T => files[`../../data/${path}`] as T
const draft = read<Draft>('learn/draft.json')
const guide = (id: string) => read<Guide>(`guides/${id}.json`)
const otp = (id: string) => read<Otp>(`otp/${id}.json`)

interface Setup {
  enemies?: string[]
  sheets?: Matchup[]
  /** Situations en plus de celles reconnues. */
  on?: Situation[]
}
function plan(id: string, { enemies = [], sheets = [], on = [] }: Setup = {}): Plan {
  const g = guide(id)
  const detected = detect(enemies, g.role, draft)
  const active = new Set<Situation>([...ENEMY_SITUATIONS.filter((s) => detected.get(s)!.on), ...on])
  return planBuild({ guide: g, otp: otp(id), base: planBase(g, sheets), enemies, active, detected })
}
const names = (p: Plan) => p.items.map((i) => i.name)
const lit = (enemies: string[], role: 'mid' | 'adc' = 'mid') => [...detect(enemies, role, draft)].filter(([, d]) => d.on).map(([s]) => s)

describe('detect', () => {
  it('reconnaît les situations d’une équipe complète', () => {
    expect(lit(['Ornn', 'Sejuani', 'Ahri', 'Jinx', 'Leona'])).toEqual(expect.arrayContaining(['tanks', 'cc']))
    expect(lit(['Ornn', 'Sejuani', 'Ahri', 'Jinx', 'Leona'])).not.toContain('squishy')
    expect(lit(['Jayce', 'Graves', 'Zed', 'Jhin', 'Pyke'])).toContain('ad')
    expect(lit(['Kennen', 'Elise', 'Ahri', 'Ezreal', 'Lux'])).toContain('ap')
  })
  it('ne dit presque rien avec un seul pick', () => {
    expect(lit(['Ahri'])).toEqual([])
    expect(lit([])).toEqual([])
  })
  it('compte un gros soigneur pour deux, et demande moins de plongeurs contre un ADC', () => {
    expect(lit(['Soraka'], 'adc')).toEqual(['heal', 'shield'])
    expect(lit(['Sylas'], 'adc')).toEqual([])
    expect(lit(['Zed', 'Vi'], 'adc')).toContain('dive')
    expect(lit(['Zed', 'Vi'], 'mid')).not.toContain('dive')
  })
  it('reste muet sans les traits de draft', () => {
    expect([...detect(['Ornn', 'Sion'], 'mid', null).values()].some((d) => d.on)).toBe(false)
  })
})

describe('planBase', () => {
  const sheet = (role: 'adc' | 'support', enemy: string) => read<Matchup>(`matchups/Samira/${role}-${enemy}.json`)
  it('part du guide sans fiche', () => {
    expect(planBase(guide('Samira'), [])).toEqual({
      runes: { value: 'conqueror' }, build: { value: 'crit-dominik' }, start: { value: 'doran-blade' }, summoners: { value: ['flash', 'barrier'] }, sheet: false,
    })
  })
  it('garde le choix de la fiche qui s’écarte du défaut', () => {
    const base = planBase(guide('Samira'), [sheet('adc', 'Jinx'), sheet('support', 'Leona')])
    expect(base.summoners).toEqual({ value: ['flash', 'cleanse'], lane: 'Leona' })
    expect(base.sheet).toBe(true)
  })
})

describe('planBuild', () => {
  it('ne change rien sans équipe adverse', () => {
    const p = plan('Jinx')
    expect(names(p)).toEqual(['Lunettes Hextech C44', 'Ouragan de Runaan', "Lame d'infini", 'Salutations de Dominik', 'Ange gardien', 'Soif-de-sang'])
    expect(p.items.every((i) => i.why.length === 0)).toBe(true)
    expect(p.tips).toEqual([])
  })

  it('change tout le plan contre les tanks, et dit pourquoi', () => {
    const p = plan('Katarina', { enemies: ['Ornn', 'Sejuani', 'Galio'] })
    expect(p.build.value.id).toBe('ad-onhit')
    expect(p.runes.page.id).toBe('conqueror')
    expect(p.build.why[0]!.enemies).toEqual(['Ornn', 'Sejuani', 'Galio'])
    expect(names(p).slice(0, 2)).toEqual(['Lame du roi déchu', 'Tueur de krakens'])
  })

  it('garde l’objet déjà à sa place, en le disant', () => {
    const zhonya = plan('Akali', { on: ['dive'] }).items[2]!
    expect(zhonya.name).toBe('Sablier de Zhonya')
    expect(zhonya.why).toMatchObject([{ kept: true }])
  })

  it('fait passer la règle la plus importante d’abord quand deux objets veulent la même place', () => {
    // Plongeurs avant équipe fragile : le Sablier garde la 3e place, la Coiffe reste derrière.
    const p = plan('Akali', { on: ['dive', 'squishy'] })
    expect(names(p).slice(2, 4)).toEqual(['Sablier de Zhonya', 'Coiffe de Rabadon'])
  })

  it('remplace un objet par son équivalent, sans garder les deux', () => {
    const p = plan('Twitch', { on: ['heal'] })
    expect(names(p)).toContain('Rappel mortel')
    expect(names(p)).not.toContain('Salutations de Dominik')
  })

  it('laisse un objet interdit avec un autre, déjà posé, répondre aux deux situations', () => {
    const p = plan('Samira', { on: ['heal', 'tanks'] })
    const pen = p.items[2]!
    expect(pen.name).toBe('Rappel mortel')
    expect(pen.why.map((w) => w.rule.when)).toEqual(['heal', 'tanks'])
  })

  it('coupe vraiment les soins, même contre des tanks', () => {
    // Deux objets de pénétration sont interdits ensemble : la règle des soins doit passer avant celle des tanks.
    for (const { id } of MY_CHAMPIONS) for (const other of ENEMY_SITUATIONS) {
      const rule = plan(id, { on: ['heal', other] }).items.find((i) => i.why.some((w) => w.rule.when === 'heal'))
      if (rule) expect(rule.name, `${id}, ${other}`).toBe('Rappel mortel')
    }
  })

  it('ne colore pas un objet que deux situations confirment', () => {
    const p = plan('Akali', { on: ['dive', 'ad'] })
    expect(p.items[2]!.why.map((w) => [w.rule.when, w.kept])).toEqual([['dive', true], ['ad', true]])
  })

  it('laisse le sort d’invocateur de la fiche passer devant', () => {
    const leona = read<Matchup>('matchups/Samira/support-Leona.json')
    expect(plan('Samira', { on: ['dive'] }).summoners.value).toEqual(['flash', 'exhaust'])
    expect(plan('Samira', { sheets: [leona], on: ['dive'] }).summoners).toMatchObject({ value: ['flash', 'cleanse'], lane: 'Leona', why: [] })
  })

  it('ne touche pas au départ quand une fiche le donne', () => {
    const ahri = read<Matchup>('matchups/Katarina/Ahri.json')
    expect(plan('Katarina', { on: ['poke'] }).start.value.id).toBe('doran-shield')
    expect(plan('Katarina', { sheets: [ahri], on: ['poke'] }).start.value.id).toBe(ahri.setup.start)
  })

  it('réagit à un champion précis, sans situation', () => {
    const p = plan('Twitch', { enemies: ['Malzahar'] })
    expect(names(p)[4]).toBe('Cimeterre mercuriel')
    expect(p.items[4]!.why[0]!.enemies).toEqual(['Malzahar'])
  })

  it('dit quand aucun OTP ne change rien', () => {
    expect(plan('Jinx', { on: ['shield'] }).silent).toEqual(['shield'])
    expect(plan('Zed', { on: ['shield'] }).silent).toEqual([])
  })

  it('passe Twitch en AP avec des alliés tous AD', () => {
    const p = plan('Twitch', { on: ['ally-ad', 'cc'] })
    expect(p.build.value.id).toBe('ap')
    expect(p.summoners.value).toEqual(['flash', 'ignite'])
    expect(p.items[0]!.name).toBe('Dent de Nashor')
  })

  // Toutes les paires et tous les trios de situations, pour chaque champion : le plan reste toujours jouable.
  it.each(MY_CHAMPIONS.map((c) => c.id))('%s : toujours un build complet, sans doublon ni objets interdits ensemble', (id) => {
    const all: Situation[] = [...ENEMY_SITUATIONS, 'ally-ad', 'ally-ap', 'ahead', 'behind']
    const g = guide(id)
    for (const a of all) for (const b of all) for (const c of all) {
      const p = plan(id, { on: [...new Set([a, b, c])], enemies: ['Malzahar', 'Lux'] })
      const list = names(p)
      const where = `${id} : ${a}, ${b}, ${c} → ${list.join(', ')}`
      expect(list.length, where).toBe(Math.min(PLAN_ITEMS[g.role], p.build.value.core.length + p.build.value.next.length))
      expect(new Set(list).size, where).toBe(list.length)
      for (const group of EXCLUSIVE_ITEMS) expect(list.filter((i) => group.includes(i)).length, where).toBeLessThan(2)
      expect(p.summoners.value[0], where).not.toBe(p.summoners.value[1])
    }
  })
})
