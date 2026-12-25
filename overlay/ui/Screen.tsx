/**
 * Ce qui est posé sur le jeu : des petits blocs d'icônes pendant la partie, la fiche quand on l'ouvre.
 * Le même écran sert d'aperçu dans les réglages, où tout se déplace à la souris.
 */
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { championName, useBundle, useLearn } from '../../src/app/content.ts'
import { adviceFor } from '../advice.ts'
import type { KnownMatch } from '../advice.ts'
import type { OverlayState, Placed, Position } from '../types.ts'
import { BuildBlock, SkillsBlock, WatchBlock } from './Blocks.tsx'
import { useOverlay } from './bridge.ts'
import { currentPage } from './pages.ts'
import { Sheet } from './Sheet.tsx'

type Move = (id: Placed, position: Position) => void

export function Panel() {
  const state = useOverlay()
  return state && state.phase !== 'idle' ? <Screen state={state} /> : null
}

export function Screen({ state, onMove }: { state: OverlayState; onMove?: Move }) {
  const { match, settings, view } = state
  if (view === 'hidden') return null
  const style = { '--ov-bg': `${settings.background}%`, '--ov-scale': settings.scale / 100 } as CSSProperties
  return (
    <div className={`ov ov--${settings.side}${settings.background < 50 ? ' ov--bare' : ''}`} style={style}>
      {!match ? <Dock><Note>LaneLab cherche ton matchup…</Note></Dock>
        : match.kind === 'notMine' ? <Dock><Note>Pas de fiches LaneLab pour {match.champion}.</Note></Dock>
        : <Known match={match} state={state} onMove={onMove} />}
    </div>
  )
}

const Dock = ({ children }: { children: ReactNode }) => <div className="ov__dock">{children}</div>
const Note = ({ children }: { children: ReactNode }) => <p className="ov__box ov__note">{children}</p>

function Known({ match, state, onMove }: { match: KnownMatch; state: OverlayState; onMove?: Move }) {
  const { data: bundle } = useBundle(match.me)
  const { data: learn } = useLearn()
  if (!bundle || !learn) return null
  const { settings } = state
  const advice = adviceFor(match, bundle, learn.draft)
  const page = currentPage(match, bundle, state)
  // Adversaire direct inconnu : les blocs suivent celui choisi dans la fiche.
  const watched = match.kind === 'lane' ? match.lane.map((l) => l.enemy) : page.sheet ? [page.sheet.enemy] : []
  const items: { id: Placed; node: ReactNode }[] =
    state.view === 'sheet'
      ? [{ id: 'sheet', node: <Sheet match={match} state={state} bundle={bundle} learn={learn} advice={advice} /> }]
      : settings.blocks.flatMap((id): { id: Placed; node: ReactNode }[] => {
          if (id === 'watch') {
            const sheets = watched.flatMap((enemy) => bundle.sheets.find((s) => s.enemy === enemy) ?? [])
            return sheets.length > 0 ? [{ id, node: <WatchBlock sheets={sheets} bundle={bundle} /> }] : []
          }
          if (id === 'skills') return bundle.guide ? [{ id, node: <SkillsBlock guide={bundle.guide} kit={bundle.kits[match.me]} /> }] : []
          return advice ? [{ id, node: <BuildBlock advice={advice} /> }] : []
        })
  const docked = items.filter((i) => !settings.positions[i.id])
  const box = ({ id, node }: (typeof items)[number]) => (
    <Box key={id} id={id} position={settings.positions[id]} onMove={onMove}>{node}</Box>
  )
  return (
    <>
      {docked.length > 0 && <Dock>{docked.map(box)}</Dock>}
      {items.filter((i) => settings.positions[i.id]).map(box)}
      {items.length === 0 && state.view === 'blocks' && watched.length > 0 && onMove && <Dock><Note>Aucun bloc choisi contre {championName(watched[0]!)}.</Note></Dock>}
    </>
  )
}

/** Un élément posé à sa place. Dans l'aperçu, on le prend et on le glisse. */
function Box({ id, position, onMove, children }: { id: Placed; position?: Position; onMove?: Move; children: ReactNode }) {
  const style = position ? { left: `${position.x * 100}%`, top: `${position.y * 100}%`, translate: `${-position.x * 100}% ${-position.y * 100}%` } : undefined
  const grab = (e: PointerEvent<HTMLDivElement>) => {
    if (!onMove) return
    e.preventDefault()
    const el = e.currentTarget
    const box = el.getBoundingClientRect()
    const area = el.closest('.ov')!.getBoundingClientRect()
    const from = { x: e.clientX, y: e.clientY }
    const unit = (v: number) => Math.min(1, Math.max(0, v))
    const drag = (ev: globalThis.PointerEvent) => {
      if (ev.buttons === 0) return
      onMove(id, {
        x: unit((box.left - area.left + ev.clientX - from.x) / (area.width - box.width)),
        y: unit((box.top - area.top + ev.clientY - from.y) / (area.height - box.height)),
      })
    }
    const stop = new AbortController()
    window.addEventListener('pointermove', drag, { signal: stop.signal })
    for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, () => stop.abort(), { signal: stop.signal })
  }
  return (
    <div className={`ov__item${position ? ' is-placed' : ''}${onMove ? ' is-movable' : ''}`} data-item={id} style={style} onPointerDown={grab}>
      <div className="ov__box">{children}</div>
    </div>
  )
}
