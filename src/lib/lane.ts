/** Une « lane » : mon champion face à un adversaire (mid) ou deux (ADC et support adverses). */
import type { ChampionBundle } from '../data/app-types.ts'
import type { EnemyRole, Matchup } from '../data/schema.ts'
import type { Route } from './routes.ts'
import type { Enemies } from './state.ts'

export interface LaneEntry {
  role: EnemyRole
  enemy: string
}

/** Adversaires d'une route de fiche ou de mode en game, dans l'ordre mid, ADC, support. */
export function laneOf(route: { mid?: string | undefined; adc?: string | undefined; sup?: string | undefined }): LaneEntry[] {
  const lane: LaneEntry[] = []
  if (route.mid) lane.push({ role: 'mid', enemy: route.mid })
  if (route.adc) lane.push({ role: 'adc', enemy: route.adc })
  if (route.sup) lane.push({ role: 'support', enemy: route.sup })
  return lane
}

export const enemiesOf = (lane: readonly LaneEntry[]): Enemies => Object.fromEntries(lane.map((l) => [l.role, l.enemy]))

export const findSheet = (bundle: ChampionBundle, entry: LaneEntry): Matchup | undefined =>
  bundle.sheets.find((s) => s.role === entry.role && s.enemy === entry.enemy)

/** Route de la fiche correspondant aux adversaires d'une partie. */
export function sheetRoute(me: string, enemies: Enemies): Route {
  if (enemies.mid) return { name: 'sheet', me, enemy: enemies.mid }
  const route: Route = { name: 'bot', me }
  if (enemies.adc) route.adc = enemies.adc
  if (enemies.support) route.sup = enemies.support
  return route
}

/** Route du mode en game pour la même lane. */
export function gameRoute(me: string, enemies: Enemies): Route {
  if (enemies.mid) return { name: 'game', me, mid: enemies.mid }
  const route: Route = { name: 'game', me }
  if (enemies.adc) route.adc = enemies.adc
  if (enemies.support) route.sup = enemies.support
  return route
}

/** Route de « Build selon la game » avec les picks adverses déjà connus (0 à 5). */
export function buildRoute(me: string, picks: { enemies: readonly string[]; lane?: string | undefined; support?: string | undefined }): Route {
  const route: Route = { name: 'build', me }
  if (picks.enemies.length > 0) route.vs = picks.enemies
  if (picks.lane) route.lane = picks.lane
  if (picks.support) route.sup = picks.support
  return route
}
