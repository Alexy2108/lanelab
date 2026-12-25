/** La fenêtre de LaneLab Overlay : état de la détection, démo et réglages du panneau. */
import { useState } from 'react'
import { championName, INDEX, MINE, roleOf, useBundle, useLearn } from '../../src/app/content.ts'
import type { LaneEntry } from '../../src/lib/lane.ts'
import { adviceFor, itemSet } from '../advice.ts'
import type { KnownMatch } from '../advice.ts'
import { KEYS, SECTIONS } from '../types.ts'
import type { OverlayState, SectionId, Settings } from '../types.ts'
import { send, useOverlay } from './bridge.ts'

function status({ phase, match }: OverlayState): string {
  if (phase === 'idle') return 'En attente d’une partie. Lance LoL, le panneau s’affichera tout seul.'
  if (!match) return 'Partie trouvée, je cherche ton matchup…'
  if (match.kind === 'notMine') return `Tu joues ${match.champion}, qui n’a pas de fiches LaneLab.`
  const prefix = phase === 'demo' ? 'Démo : ' : ''
  if (match.kind === 'choose') return `${prefix}${championName(match.me)}, adversaire direct inconnu.`
  return `${prefix}${championName(match.me)} contre ${match.lane.map((l) => championName(l.enemy)).join(' et ')}`
}

/** Matchup dont on copie le set. En démo, l'équipe d'exemple ne compte pas : seulement la lane choisie. */
function setMatch({ phase, match }: OverlayState): KnownMatch | null {
  if (!match || match.kind === 'notMine') return null
  return phase === 'demo' && match.kind === 'lane' ? { ...match, enemies: match.lane.map((l) => l.enemy) } : match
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
      <ItemSet match={setMatch(state)} />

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
      {state.displays.length > 1 && (
        <Field label="Écran">
          <select value={settings.display ?? ''} onChange={(e) => set({ display: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Écran principal</option>
            {state.displays.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </Field>
      )}

      <h2>Pages</h2>
      <Sections value={settings.sections} onChange={(sections) => set({ sections })} />
      <label className="ct__check">
        <input type="checkbox" checked={settings.mini} onChange={(e) => set({ mini: e.target.checked })} />
        Barre mini (sorts et objets) avant de tout cacher
      </label>

      <h2>Touches</h2>
      <KeyField label={settings.mini ? 'Réduire, cacher, afficher' : 'Afficher ou cacher'} name="toggleKey" settings={settings} set={set} />
      <KeyField label="Page suivante" name="nextKey" settings={settings} set={set} />
      <KeyField label="Page précédente" name="previousKey" settings={settings} set={set} />

      <p className="ct__legal">
        Prototype personnel. LaneLab n’est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque
        participant officiellement à la production ou à la gestion de ses jeux. Fiches du patch {INDEX.patch ?? '?'}.
      </p>
    </main>
  )
}

/** Les autres postes d'une équipe adverse d'exemple, pour voir le build s'adapter. */
function exampleTeam(lane: string[], bot: boolean): string[] {
  const others = bot ? ['Ornn', 'Vi', 'Ahri'] : ['Ornn', 'Vi', 'Caitlyn', 'Soraka']
  return [...new Set([...others, ...lane])]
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
  const start = () => {
    const lane = roles.map((role) => ({ role, enemy: pick(role) }))
    send({ type: 'demo', match: { kind: 'lane', me, lane, enemies: exampleTeam(lane.map((l) => l.enemy), bot), allies: [] } })
  }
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

function KeyField({ label, name, settings, set }: { label: string; name: 'toggleKey' | 'nextKey' | 'previousKey'; settings: Settings; set: (patch: Partial<Settings>) => void }) {
  const taken = (['toggleKey', 'nextKey', 'previousKey'] as const).filter((k) => k !== name).map((k) => settings[k])
  return (
    <Field label={label}>
      <select value={settings[name]} onChange={(e) => set({ [name]: e.target.value })}>
        {KEYS.filter((k) => !taken.includes(k)).map((k) => <option key={k}>{k}</option>)}
      </select>
    </Field>
  )
}

function Sections({ value, onChange }: { value: SectionId[]; onChange: (v: SectionId[]) => void }) {
  return (
    <div className="ct__checks">
      {SECTIONS.map(({ id, label }) => {
        const on = value.includes(id)
        return (
          <label key={id} className="ct__check">
            <input type="checkbox" checked={on} disabled={on && value.length === 1} onChange={() => onChange(on ? value.filter((v) => v !== id) : [...value, id])} />
            {label}
          </label>
        )
      })}
    </div>
  )
}

/** Le build LaneLab, à coller dans la boutique du client. Rien n'est écrit dans LoL par l'app. */
function ItemSet({ match }: { match: KnownMatch | null }) {
  const [picked, setPicked] = useState('Katarina')
  const [copied, setCopied] = useState('')
  const me = match?.me ?? picked
  const { data: bundle } = useBundle(me)
  const { data: learn } = useLearn()
  const against = match?.kind === 'lane' ? match.lane.map((l) => championName(l.enemy)).join(' et ') : ''
  const title = `LaneLab ${championName(me)}${against && ` contre ${against}`}`
  const copy = () => {
    if (!bundle?.guide || !learn) return
    const advice = adviceFor(match ?? { kind: 'choose', me, enemies: [], allies: [] }, bundle, learn.draft)
    if (!advice) return
    send({ type: 'copy', text: itemSet(title, me, bundle.guide, advice.plan, INDEX.items) })
    setCopied(title)
  }
  return (
    <section>
      <h2>Set d’objets pour la boutique</h2>
      {!match && (
        <Field label="Champion">
          <select value={picked} onChange={(e) => setPicked(e.target.value)}>
            {MINE.map((c) => <option key={c.id} value={c.id}>{championName(c.id)}</option>)}
          </select>
        </Field>
      )}
      <div className="ct__buttons">
        <button type="button" className="btn btn--soft" onClick={copy}>Copier le set {championName(me)}</button>
      </div>
      <p className="ct__tip" role="status">
        {copied === title ? 'Copié. ' : ''}Dans le client LoL : Collection, Objets, importer un set, puis colle.
      </p>
    </section>
  )
}
