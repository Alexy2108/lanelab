/** La fenêtre de LaneLab Overlay : état de la détection, démo et réglages du panneau. */
import { useState } from 'react'
import { championName, INDEX, MINE, roleOf } from '../../src/app/content.ts'
import type { LaneEntry } from '../../src/lib/lane.ts'
import { KEYS } from '../types.ts'
import type { OverlayState, Settings } from '../types.ts'
import { send, useOverlay } from './bridge.ts'

function status({ phase, match }: OverlayState): string {
  if (phase === 'idle') return 'En attente d’une partie. Lance LoL, le panneau s’affichera tout seul.'
  if (!match) return 'Partie trouvée, je cherche ton matchup…'
  if (match.kind === 'notMine') return `Tu joues ${match.champion}, qui n’a pas de fiches LaneLab.`
  const prefix = phase === 'demo' ? 'Démo : ' : ''
  if (match.kind === 'choose') return `${prefix}${championName(match.me)}, adversaire direct inconnu.`
  return `${prefix}${championName(match.me)} contre ${match.lane.map((l) => championName(l.enemy)).join(' et ')}`
}

export function Control() {
  const state = useOverlay()
  if (!state) return null
  const { settings } = state
  const set = (patch: Partial<Settings>) => send({ type: 'settings', patch })
  return (
    <main className="ct">
      <h1>LaneLab Overlay</h1>
      <p className={`ct__status ct__status--${state.phase}`} role="status">{status(state)}</p>
      {state.refusedKeys.length > 0 && (
        <p className="ct__warn">Windows refuse {state.refusedKeys.join(' et ')}, déjà utilisé par une autre app. Choisis une autre touche.</p>
      )}
      <p className="ct__tip">Dans LoL, règle Vidéo &gt; Mode de fenêtre sur « Sans bordure ». En plein écran, le panneau peut rester caché derrière le jeu.</p>

      <Demo running={state.phase === 'demo'} blocked={state.phase === 'game'} />

      <h2>Panneau</h2>
      <Field label="Côté">
        <select value={settings.side} onChange={(e) => set({ side: e.target.value as Settings['side'] })}>
          <option value="left">Gauche</option>
          <option value="right">Droite</option>
        </select>
      </Field>
      <Range label="Hauteur" value={settings.vertical} min={0} max={100} onChange={(vertical) => set({ vertical })} />
      <Range label="Taille" value={settings.scale} min={70} max={140} onChange={(scale) => set({ scale })} />
      <Range label="Opacité" value={settings.opacity} min={40} max={100} onChange={(opacity) => set({ opacity })} />
      <KeyField label="Afficher ou cacher" value={settings.toggleKey} other={settings.nextKey} onChange={(toggleKey) => set({ toggleKey })} />
      <KeyField label="Page suivante" value={settings.nextKey} other={settings.toggleKey} onChange={(nextKey) => set({ nextKey })} />

      <p className="ct__legal">
        Prototype personnel. LaneLab n’est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque
        participant officiellement à la production ou à la gestion de ses jeux. Fiches du patch {INDEX.patch ?? '?'}.
      </p>
    </main>
  )
}

function Demo({ running, blocked }: { running: boolean; blocked: boolean }) {
  const [me, setMe] = useState('Katarina')
  const bot = roleOf(me) === 'adc'
  const enemiesFor = (id: string, role: LaneEntry['role']) =>
    INDEX.sheets.filter((s) => s.me === id && s.role === role).map((s) => s.enemy).sort((a, b) => championName(a).localeCompare(championName(b), 'fr'))
  const [picks, setPicks] = useState<Partial<Record<LaneEntry['role'], string>>>({ mid: 'Ahri', adc: 'Caitlyn', support: 'Thresh' })
  const roles: LaneEntry['role'][] = bot ? ['adc', 'support'] : ['mid']
  const pick = (role: LaneEntry['role']) => {
    const list = enemiesFor(me, role)
    return list.includes(picks[role] ?? '') ? picks[role]! : list[0]!
  }
  const start = () => send({ type: 'demo', match: { kind: 'lane', me, lane: roles.map((role) => ({ role, enemy: pick(role) })) } })
  return (
    <section>
      <h2>Démo sans lancer LoL</h2>
      <Field label="Mon champion">
        <select value={me} onChange={(e) => setMe(e.target.value)}>
          {MINE.map((c) => <option key={c.id} value={c.id}>{championName(c.id)}</option>)}
        </select>
      </Field>
      {roles.map((role) => (
        <Field key={role} label={role === 'mid' ? 'Adversaire' : role === 'adc' ? 'ADC adverse' : 'Support adverse'}>
          <select value={pick(role)} onChange={(e) => setPicks({ ...picks, [role]: e.target.value })}>
            {enemiesFor(me, role).map((id) => <option key={id} value={id}>{championName(id)}</option>)}
          </select>
        </Field>
      ))}
      <div className="ct__buttons">
        <button type="button" className="btn btn--primary" disabled={blocked} onClick={start}>Afficher le panneau</button>
        {running && <button type="button" className="btn btn--soft" onClick={() => send({ type: 'stopDemo' })}>Arrêter la démo</button>}
      </div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="ct__field"><span>{label}</span>{children}</label>
}

function Range({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <Field label={`${label} (${value} %)`}>
      <input type="range" min={min} max={max} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </Field>
  )
}

function KeyField({ label, value, other, onChange }: { label: string; value: string; other: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {KEYS.filter((k) => k !== other).map((k) => <option key={k}>{k}</option>)}
      </select>
    </Field>
  )
}
