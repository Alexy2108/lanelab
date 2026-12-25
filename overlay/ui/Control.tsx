/** La fenêtre de LaneLab Overlay : état de la détection, aperçu où placer les blocs, réglages. */
import { useLayoutEffect, useRef, useState } from 'react'
import { championName, INDEX, MINE, roleOf, useBundle, useLearn } from '../../src/app/content.ts'
import type { LaneEntry } from '../../src/lib/lane.ts'
import { adviceFor, itemSet } from '../advice.ts'
import type { KnownMatch } from '../advice.ts'
import { AUTO_CLOSE, BLOCKS, KEYS, SECTIONS } from '../types.ts'
import type { Match, OverlayState, Settings, View } from '../types.ts'
import { send, useOverlay } from './bridge.ts'
import { Screen } from './Screen.tsx'

function status({ phase, match }: OverlayState): string {
  if (phase === 'idle') return 'En attente d’une partie. Lance LoL, tout s’affichera tout seul.'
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
  const [sample, setSample] = useState<Match>(() => sampleMatch('Katarina', DEFAULT_PICKS))
  if (!state) return null
  const { settings, phase } = state
  const set = (patch: Partial<Settings>) => send({ type: 'settings', patch })
  return (
    <main className="ct">
      <header>
        <h1>LaneLab Overlay</h1>
        <p className={`ct__status ct__status--${phase}`} role="status">{status(state)}</p>
      </header>
      {state.refusedKeys.length > 0 && (
        <p className="ct__warn">Windows refuse {state.refusedKeys.join(' et ')}, déjà utilisé par une autre app. Choisis une autre touche.</p>
      )}

      <div className="ct__side ct__side--main">
        <Preview state={{ ...state, match: state.match ?? sample }} set={set} />
        <section>
          <h2>Touches</h2>
          <KeyField label="Ouvrir ou fermer la fiche" name="sheetKey" settings={settings} set={set} />
          <KeyField label="Onglet suivant" name="nextKey" settings={settings} set={set} />
          <KeyField label="Tout cacher" name="hideKey" settings={settings} set={set} />
        </section>

        <ItemSet match={setMatch(state)} />
      </div>

      <div className="ct__side">
        <Demo running={phase === 'demo'} blocked={phase === 'game'} onPick={setSample} />

        <section>
          <h2>Blocs pendant la partie</h2>
          {BLOCKS.map(({ id, label, hint }) => (
            <Check key={id} label={label} hint={hint} checked={settings.blocks.includes(id)} onChange={() => set({ blocks: toggled(settings.blocks, id) })} />
          ))}
        </section>

        <section>
          <h2>Apparence</h2>
          <Field label="Côté">
            <select value={settings.side} onChange={(e) => set({ side: e.target.value as Settings['side'] })}>
              <option value="left">Gauche</option>
              <option value="right">Droite</option>
            </select>
          </Field>
          <Range label="Taille" value={settings.scale} min={70} max={140} onChange={(scale) => set({ scale })} />
          <Range label="Fond" value={settings.background} min={0} max={100} onChange={(background) => set({ background })} />
          {state.displays.length > 1 && (
            <Field label="Écran">
              <select value={settings.display ?? ''} onChange={(e) => set({ display: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Écran principal</option>
                {state.displays.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </Field>
          )}
        </section>

        <section>
          <h2>Fiche du matchup</h2>
          <Field label="Se replie toute seule">
            <select value={settings.autoClose} onChange={(e) => set({ autoClose: Number(e.target.value) })}>
              {AUTO_CLOSE.map((s) => <option key={s} value={s}>{s === 0 ? 'Jamais' : `Après ${s} s`}</option>)}
            </select>
          </Field>
          <div className="ct__checks">
            {SECTIONS.map(({ id, label }) => {
              const checked = settings.sections.includes(id)
              return <Check key={id} label={label} checked={checked} disabled={checked && settings.sections.length === 1} onChange={() => set({ sections: toggled(settings.sections, id) })} />
            })}
          </div>
        </section>

        <section>
          <p className="ct__tip">Dans LoL, règle Vidéo &gt; Mode de fenêtre sur « Sans bordure ». En plein écran, l’overlay peut rester caché derrière le jeu.</p>
          <p className="ct__legal">
            Prototype personnel. LaneLab n’est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque
            participant officiellement à la production ou à la gestion de ses jeux. Fiches du patch {INDEX.patch ?? '?'}.
          </p>
        </section>
      </div>
    </main>
  )
}

const toggled = <T,>(list: readonly T[], id: T): T[] => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id])

/** L'écran de jeu en petit : mêmes composants que sur le jeu, à prendre et à glisser. */
function Preview({ state, set }: { state: OverlayState; set: (patch: Partial<Settings>) => void }) {
  const [view, setView] = useState<View>('blocks')
  const [page, setPage] = useState(0)
  const frame = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setZoom(entry!.contentRect.width / 1920))
    watch.observe(frame.current!)
    return () => watch.disconnect()
  }, [])
  const { positions } = state.settings
  return (
    <div className="ct__stage">
      <div className="pv" ref={frame}>
        <div className="pv__screen" style={{ transform: `scale(${zoom})` }}>
          <span className="pv__hud" style={{ right: 0, bottom: 0, width: 280, height: 280 }}>Minicarte</span>
          <span className="pv__hud" style={{ left: 600, bottom: 0, width: 720, height: 150 }}>Tes sorts et objets</span>
          <span className="pv__hud" style={{ left: 0, bottom: 150, width: 420, height: 210 }}>Chat</span>
          <Screen state={{ ...state, view, page }} onMove={(id, position) => set({ positions: { ...positions, [id]: position } })} />
        </div>
      </div>
      <div className="ct__under">
        <div className="segmented" style={{ '--n': 2, '--i': view === 'blocks' ? 0 : 1 } as React.CSSProperties}>
          <button type="button" className="segmented__btn" aria-pressed={view === 'blocks'} onClick={() => setView('blocks')}>Blocs</button>
          <button type="button" className="segmented__btn" aria-pressed={view === 'sheet'} onClick={() => setView('sheet')}>Fiche</button>
        </div>
        {view === 'sheet' && <button type="button" className="btn btn--soft" onClick={() => setPage(page + 1)}>Onglet suivant</button>}
        {Object.keys(positions).length > 0 && <button type="button" className="btn btn--soft" onClick={() => set({ positions: {} })}>Remettre en place</button>}
      </div>
      <p className="ct__tip">Glisse un bloc pour le poser où tu veux. Les zones du jeu sont indicatives.</p>
    </div>
  )
}

const DEFAULT_PICKS: Picks = { mid: 'Ahri', adc: 'Caitlyn', support: 'Thresh' }
type Picks = Partial<Record<LaneEntry['role'], string>>
const rolesOf = (me: string): LaneEntry['role'][] => (roleOf(me) === 'adc' ? ['adc', 'support'] : ['mid'])
const enemiesFor = (me: string, role: LaneEntry['role']) =>
  INDEX.sheets.filter((s) => s.me === me && s.role === role).map((s) => s.enemy).sort((a, b) => championName(a).localeCompare(championName(b), 'fr'))
function pickOf(me: string, role: LaneEntry['role'], picks: Picks): string {
  const list = enemiesFor(me, role)
  return list.find((id) => id === picks[role]) ?? list[0]!
}

function sampleMatch(me: string, picks: Picks): Match {
  const lane = rolesOf(me).map((role) => ({ role, enemy: pickOf(me, role, picks) }))
  return { kind: 'lane', me, lane, enemies: exampleTeam(lane.map((l) => l.enemy), roleOf(me) === 'adc'), allies: [] }
}

/** Les autres postes d'une équipe adverse d'exemple, pour voir le build s'adapter. */
function exampleTeam(lane: string[], bot: boolean): string[] {
  const others = bot ? ['Ornn', 'Vi', 'Ahri'] : ['Ornn', 'Vi', 'Caitlyn', 'Soraka']
  return [...new Set([...others, ...lane])]
}

function Demo({ running, blocked, onPick }: { running: boolean; blocked: boolean; onPick: (match: Match) => void }) {
  const [me, setMe] = useState('Katarina')
  const [picks, setPicks] = useState(DEFAULT_PICKS)
  const choose = (nextMe: string, nextPicks: Picks) => {
    setMe(nextMe)
    setPicks(nextPicks)
    const match = sampleMatch(nextMe, nextPicks)
    onPick(match)
    if (running) send({ type: 'demo', match })
  }
  return (
    <section>
      <h2>Démo sans lancer LoL</h2>
      <Field label="Mon champion">
        <select value={me} onChange={(e) => choose(e.target.value, picks)}>
          {MINE.map((c) => <option key={c.id} value={c.id}>{championName(c.id)}</option>)}
        </select>
      </Field>
      {rolesOf(me).map((role) => (
        <Field key={role} label={role === 'mid' ? 'Adversaire' : role === 'adc' ? 'ADC adverse' : 'Support adverse'}>
          <select value={pickOf(me, role, picks)} onChange={(e) => choose(me, { ...picks, [role]: e.target.value })}>
            {enemiesFor(me, role).map((id) => <option key={id} value={id}>{championName(id)}</option>)}
          </select>
        </Field>
      ))}
      {running
        ? <button type="button" className="btn btn--soft" onClick={() => send({ type: 'stopDemo' })}>Arrêter la démo</button>
        : <button type="button" className="btn btn--primary" disabled={blocked} onClick={() => send({ type: 'demo', match: sampleMatch(me, picks) })}>Afficher sur l’écran</button>}
    </section>
  )
}

function Check({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className="ct__check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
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

function KeyField({ label, name, settings, set }: { label: string; name: 'sheetKey' | 'nextKey' | 'hideKey'; settings: Settings; set: (patch: Partial<Settings>) => void }) {
  const taken = (['sheetKey', 'nextKey', 'hideKey'] as const).filter((k) => k !== name).map((k) => settings[k])
  return (
    <Field label={label}>
      <select value={settings[name]} onChange={(e) => set({ [name]: e.target.value })}>
        {KEYS.filter((k) => !taken.includes(k)).map((k) => <option key={k}>{k}</option>)}
      </select>
    </Field>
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
      <button type="button" className="btn btn--soft" onClick={copy}>Copier le set {championName(me)}</button>
      <p className="ct__tip" role="status">
        {copied === title ? 'Copié. ' : ''}Dans le client LoL : Collection, Objets, importer un set, puis colle.
      </p>
    </section>
  )
}
