/**
 * Reconnaît le matchup à partir de la liste des joueurs donnée par le jeu. Pur, sans réseau.
 *
 * On ne garde que le champion, l'équipe et le poste. Objets, scores, niveaux et sorts d'invocateur sont
 * aussi dans la réponse du jeu : ils ne sont jamais lus, pour que l'overlay ne montre que du contenu
 * écrit avant la partie (règle de Riot).
 */
import type { LaneEntry } from '../src/lib/lane.ts'
import type { Match } from './types.ts'

export interface LivePlayer {
  championName: string
  rawChampionName: string
  position: string
  team: string
  names: string[]
}

export interface Known {
  champions: readonly { id: string; name: string }[]
  mine: readonly { id: string; role: 'mid' | 'adc' }[]
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const norm = (s: string): string => s.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Réponse brute de `/playerlist` → les seuls champs utiles. */
export function readPlayers(raw: unknown): LivePlayer[] {
  if (!Array.isArray(raw)) return []
  return raw.map((p: Record<string, unknown>) => ({
    championName: str(p?.championName),
    rawChampionName: str(p?.rawChampionName),
    position: str(p?.position).toUpperCase(),
    team: str(p?.team),
    names: [str(p?.riotId), str(p?.riotIdGameName), str(p?.summonerName)].filter(Boolean),
  }))
}

/** "game_character_displayname_MonkeyKing" → "MonkeyKing". Le nom affiché, lui, dépend de la langue du jeu. */
export function championId(player: LivePlayer, champions: Known['champions']): string | null {
  const raw = norm(player.rawChampionName.replace(/^.*displayname_/i, ''))
  const name = norm(player.championName)
  return champions.find((c) => raw && norm(c.id) === raw)?.id ?? champions.find((c) => name && norm(c.name) === name)?.id ?? null
}

function findMe(activeName: string, players: LivePlayer[]): LivePlayer | undefined {
  const short = activeName.split('#')[0]!
  return (
    players.find((p) => p.names.some((n) => same(n, activeName))) ??
    players.find((p) => p.names.some((n) => same(n.split('#')[0]!, short)))
  )
}

/** null : la partie n'a pas encore donné assez d'informations. */
export function detect(activeName: string, players: LivePlayer[], known: Known): Match | null {
  if (!activeName) return null
  const player = findMe(activeName, players)
  if (!player) return null
  const me = championId(player, known.champions)
  const role = known.mine.find((c) => c.id === me)?.role
  if (!me || !role) return { kind: 'notMine', champion: player.championName }

  const enemies = players.filter((p) => p.team !== player.team)
  const at = (position: string) => {
    const found = enemies.filter((p) => p.position === position)
    return found.length === 1 ? championId(found[0]!, known.champions) : null
  }
  const ids = (list: LivePlayer[]) => list.map((p) => championId(p, known.champions)).filter((id) => id !== null)
  const teams = { enemies: ids(enemies), allies: ids(players.filter((p) => p.team === player.team && p !== player)) }
  const lane: LaneEntry[] = []
  if (role === 'mid' && player.position === 'MIDDLE') {
    const mid = at('MIDDLE')
    if (mid) lane.push({ role: 'mid', enemy: mid })
  }
  if (role === 'adc' && player.position === 'BOTTOM') {
    const adc = at('BOTTOM')
    const support = at('UTILITY')
    if (adc) lane.push({ role: 'adc', enemy: adc })
    if (support) lane.push({ role: 'support', enemy: support })
  }
  if (lane.length > 0) return { kind: 'lane', me, lane, ...teams }
  return { kind: 'choose', me, ...teams }
}
