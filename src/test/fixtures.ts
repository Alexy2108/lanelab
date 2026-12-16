/** Petites fabriques de contenu valide pour les tests. */
import type { Guide, Kit, Lesson, Matchup } from '../data/schema.ts'

export function makeMatchup(overrides: Partial<Matchup> = {}): Matchup {
  return {
    schema: 1,
    me: 'Katarina',
    enemy: 'Ahri',
    role: 'mid',
    patch: '26.24',
    difficulty: 3,
    verdict: 'Skill matchup : tout se joue sur le Charme, esquive-le et tu gagnes.',
    keys: [
      'Reste derrière tes sbires pour bloquer le Charme.',
      'Garde ton Shunpo pour esquiver, pas pour engager.',
      'Suis ses roams ou pousse ta vague à ton tour.',
    ],
    danger: 'Charme (E) : touché, tu prends tout son combo.',
    window: 'Dès que le Charme est parti à côté, tu peux all-in.',
    setup: { runes: 'electrocute', summoners: ['flash', 'ignite'], start: 'doran-shield', build: 'ap-burst' },
    phases: {
      early: ['Farme au Q et laisse la vague venir.', 'Pose une dague côté sbires.'],
      mid: ['Ne brûle pas ton ultime si elle a le sien.', 'Suis ses roams avec ton jungler.'],
      late: ['Entre après le Charme, sur une autre cible.'],
    },
    trading: ['Trade court sur une dague puis ressors.', 'Jamais sans sbire entre vous deux.'],
    killWindow: ['Charme raté avant le niveau 6 : va au bout.'],
    enemyPlan: 'Ahri veut te harceler à distance puis roam avec son ultime.',
    track: [
      { key: 'E', why: 'Tant qu’il est disponible, tu joues derrière tes sbires.' },
      { key: 'R', why: 'Sans ses dashs, elle ne peut plus fuir.' },
    ],
    mistakes: ['Sauter sur elle avec le Charme disponible.', 'Rester en lane pendant qu’elle roam.'],
    quiz: [
      { q: 'Qu’est-ce qui arrête le Charme d’Ahri ?', a: 'Le premier sbire touché.' },
      { q: 'Ahri rate son Charme au niveau 4. Tu fais quoi ?', a: 'Tu all-in tout de suite.' },
    ],
    sources: [],
    ...overrides,
  }
}

export function makeGuide(overrides: Partial<Guide> = {}): Guide {
  return {
    schema: 1,
    id: 'Katarina',
    role: 'mid',
    patch: '26.24',
    tagline: 'Assassin à resets : tu entres en deuxième et tu enchaînes.',
    identity: ['Chaque kill relance ton kit.', 'Tes dagues sont tes vrais dégâts.'],
    winConditions: ['Suivre les escarmouches.', 'Entrer après les contrôles.'],
    strengths: ['Resets en fight', 'Mobilité énorme'],
    weaknesses: ['Aucun contrôle', 'Ultime annulable'],
    powerSpikes: [
      { when: 'Niveau 3', what: 'Premier all-in possible.' },
      { when: 'Niveau 6', what: 'Burst pour tuer à mi-vie.' },
    ],
    skillOrder: { first: ['Q', 'E', 'W'], max: ['Q', 'E', 'W'], note: 'Q en premier pour farmer.' },
    combos: [
      { name: 'Trade court', keys: 'Q → E → W', when: 'Pour échanger sans risque.' },
      { name: 'All-in', keys: 'E → W → Q → R', when: 'Quand le contrôle est parti.' },
    ],
    runePages: [
      {
        id: 'electrocute',
        name: 'Électrocution',
        when: 'Page par défaut.',
        primaryTree: 'Domination',
        keystone: 'Électrocution',
        primary: ['Coup bas', 'Sixième sens', 'Chasseur de trésors'],
        secondaryTree: 'Précision',
        secondary: ['Triomphe', 'Coup de grâce'],
        shards: ['Force adaptative', 'Force adaptative', 'PV progressifs'],
      },
    ],
    starts: [{ id: 'doran-shield', name: 'Bouclier de Doran', items: ['Bouclier de Doran', 'Potion de soin'], when: 'Contre les mages.' }],
    builds: [
      {
        id: 'ap-burst',
        name: 'AP burst',
        when: 'Build par défaut.',
        boots: 'Chaussures de sorcier',
        core: ['Dent de Nashor', 'Sablier de Zhonya'],
        next: ['Coiffe de Rabadon'],
        situational: [{ item: 'Voile de la banshee', when: 'Un gros contrôle à bloquer.' }],
      },
    ],
    summoners: { default: ['flash', 'ignite'], note: 'Embrasement presque partout.' },
    gameplan: {
      early: ['Farme au Q jusqu’au niveau 3.', 'Regarde la carte après chaque vague.'],
      mid: ['Pousse puis bouge avec ton jungler.', 'Cherche les combats courts.'],
      late: ['Reste sur un flanc.', 'Ne commence jamais le fight.'],
    },
    teamfight: ['Compte les contrôles adverses.', 'Vise la cible la plus basse.'],
    mistakes: ['Entrer en premier.', 'Ulti sans dagues.', 'Rester en lane.'],
    draft_advice: {
      pickWhen: ['Peu de contrôles en face.', 'Plusieurs cibles fragiles.'],
      avoidWhen: ['Trois contrôles ciblés.', 'Aucune frontline alliée.'],
      bans: [
        { champion: 'Galio', why: 'Provocation et résistance magique.' },
        { champion: 'Vex', why: 'Sa peur punit tes dashs.' },
      ],
    },
    quiz: [
      { q: 'Quel est le rôle de Katarina en teamfight ?', a: 'Entrer en deuxième.' },
      { q: 'Qu’est-ce qui annule le Lotus mortel ?', a: 'N’importe quel contrôle.' },
      { q: 'D’où viennent tes dégâts ?', a: 'Des dagues ramassées.' },
    ],
    sources: [],
    ...overrides,
  }
}

export function makeKit(id = 'Ahri', overrides: Partial<Kit> = {}): Kit {
  return {
    id,
    name: id,
    title: 'Renarde à neuf queues',
    tags: ['Mage', 'Assassin'],
    resource: 'Mana',
    attackRange: 550,
    moveSpeed: 330,
    passive: { name: 'Vol essentiel', description: 'Ahri se soigne en tuant des sbires.' },
    spells: [
      { key: 'Q', id: `${id}Q`, name: "Orbe d'illusion", description: 'Lance puis rappelle son orbe.', cooldown: '7', cost: '55/65/75/85/95', range: '970', maxRank: 5 },
      { key: 'W', id: `${id}W`, name: 'Lucioles', description: 'Trois lucioles ciblent les ennemis proches.', cooldown: '9/8/7/6/5', cost: '30', range: '700', maxRank: 5 },
      { key: 'E', id: `${id}E`, name: 'Charme', description: 'Charme le premier ennemi touché.', cooldown: '12', cost: '60', range: '975', maxRank: 5 },
      { key: 'R', id: `${id}R`, name: 'Assaut spirituel', description: 'Trois dashs.', cooldown: '140/120/100', cost: '100', range: '450', maxRank: 3 },
    ],
    ...overrides,
  }
}

export function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    schema: 1,
    id: 'gestion-de-vague',
    title: 'Gérer ta vague',
    category: 'lane',
    forRole: 'all',
    patch: '26.24',
    summary: 'La position de la vague décide de qui peut trade et qui peut se faire gank.',
    tldr: ['Freeze quand tu es en avance.', 'Pousse avant de roam.'],
    sections: [{ title: 'Les trois états', body: [{ p: 'Une vague se pousse, se freeze ou se reset.' }] }],
    quiz: [{ q: 'Quand faut-il pousser sa vague ?', a: 'Avant de roam ou de rentrer en base.' }],
    sources: [],
    ...overrides,
  }
}
