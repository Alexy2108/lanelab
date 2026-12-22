/**
 * Mode en game : l'essentiel en gros, les chronos des sorts d'invocateur adverses,
 * aucune navigation, écran maintenu allumé.
 */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { INDEX, championName, isMine, summonerName, useBundle } from '../app/content.ts'
import { useNow } from '../app/hooks.ts'
import { beep, primeBeep } from '../app/beep.ts'
import { buzz, HAPTIC } from '../app/motion.ts'
import { goBack } from '../app/router.ts'
import { timers as timersStore, useTimers } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { ChampionIcon, GameIcon, SpellKey, Versus } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import { SpellScope, Txt } from '../components/SpellText.tsx'
import { GoalBar } from '../components/Goal.tsx'
import { RevisionButton } from '../components/Revision.tsx'
import { Button, Dialog, IconButton, Skeleton } from '../components/ui.tsx'
import type { LaneRoleId, SlimKit } from '../data/app-types.ts'
import type { Matchup, SummonerKey } from '../data/schema.ts'
import { formatClock, formatCooldown, formatCountdown } from '../lib/format.ts'
import { enemiesOf, findSheet, sheetRoute } from '../lib/lane.ts'
import type { LaneEntry } from '../lib/lane.ts'
import {
  adjustTimer, baseCooldown, chatText, clearClock, clearTimer, effectiveCooldown, gameTimeAt, isDone, isSoon, LANE_ROLES,
  parseClock, progress, pruneFinished, readyGameTime, remainingSec, resetTimers, ROLE_LABELS, rowHaste, setClock,
  setHaste, setSpell, startTimer, SUMMONER_KEYS, timerId,
} from '../lib/summoners.ts'
import type { Slot, TimerId, TimersState } from '../lib/summoners.ts'
import { DeathButton } from './game/Reset.tsx'
import { GameNotes } from './sheet/Notes.tsx'
import { useGameLogger } from './sheet/useGameLogger.tsx'

const LONG_PRESS_MS = 550
/** Un chrono lancé depuis moins longtemps que ça vient d'être touché : on le montre (éclair sur la touche). */
const JUST_STARTED_MS = 700

export function GamePage({ me, lane }: { me?: string | undefined; lane: LaneEntry[] }) {
  const hasLane = me !== undefined && isMine(me) && lane.length > 0
  useWakeLock()
  useEffect(() => {
    document.title = 'Mode en game · Lanelab'
  }, [])

  const title = hasLane ? `${championName(me)} · ${lane.map((l) => championName(l.enemy)).join(' + ')}` : 'Mode en game'
  const exit = () => goBack(hasLane ? sheetRoute(me, enemiesOf(lane)) : { name: 'home' })

  return (
    <div className="game">
      <header className="game__bar">
        <IconButton icon="close" label="Quitter le mode en game" onClick={exit} />
        {/* Avec une lane : les portraits disent qui affronte qui, le titre écrit ne garde que les adversaires. */}
        {hasLane && <Versus me={me} enemies={lane.map((l) => l.enemy)} />}
        <h1 className="game__title">
          {hasLane ? (
            <>
              <span className="sr-only">{championName(me)} contre </span>
              {lane.map((l) => championName(l.enemy)).join(' + ')}
            </>
          ) : (
            title
          )}
        </h1>
        <ClockButton />
      </header>
      <main id="main" className="game__main" tabIndex={-1}>
        <GoalBar me={hasLane ? me : undefined} enemies={hasLane ? enemiesOf(lane) : undefined} tone="game" />
        {hasLane && <GameEssentials me={me} lane={lane} />}
        <SummonerTimers />
        {hasLane && <GameEnd me={me} lane={lane} />}
        <DeathButton />
      </main>
    </div>
  )
}

// ───────────────────────────── l'essentiel, en gros ────────────────────────

function GameEssentials({ me, lane }: { me: string; lane: LaneEntry[] }) {
  const { data: bundle, error } = useBundle(me)
  const timers = useTimers()
  // Avant que la partie ne commence (horloge non réglée, aucun chrono) : l'écran de chargement.
  const loading = timers.clock === null && Object.keys(timers.timers).length === 0
  if (error) return null
  if (!bundle) return <Skeleton kind="lines" label="Chargement de la fiche…" />
  return (
    <>
      {loading && <RevisionButton bundle={bundle} me={me} lane={lane} tone="game" />}
      {lane.map((entry) => {
        const sheet = findSheet(bundle, entry)
        return (
          <section className="gcard" key={entry.role} aria-label={`Contre ${championName(entry.enemy)}`}>
            {lane.length > 1 && (
              <p className="gcard__enemy">
                <ChampionIcon id={entry.enemy} size={1.75} />
                {championName(entry.enemy)}
              </p>
            )}
            {sheet ? (
              <SpellScope me={me} enemies={[entry.enemy]}>
                <GameSheet sheet={sheet} kit={bundle.kits[entry.enemy]} />
              </SpellScope>
            ) : (
              <p className="gcard__none">Pas encore de fiche contre {championName(entry.enemy)}.</p>
            )}
          </section>
        )
      })}
      <GameNotes me={me} lane={lane} />
    </>
  )
}

function GameSheet({ sheet, kit }: { sheet: Matchup; kit: SlimKit | undefined }) {
  return (
    <>
      <ol className="gkeys">
        {sheet.keys.map((text, i) => (
          <li key={i}>
            <span className="gkeys__n num" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <Txt>{text}</Txt>
            </span>
          </li>
        ))}
      </ol>
      <div className="gcall gcall--danger">
        <p className="gcall__label">
          <Icon name="alert" size={1} />
          Danger
        </p>
        <p>
          <Txt>{sheet.danger}</Txt>
        </p>
      </div>
      <div className="gcall gcall--go">
        <p className="gcall__label">
          <Icon name="target" size={1} />
          Ta fenêtre
        </p>
        <p>
          <Txt>{sheet.window}</Txt>
        </p>
      </div>
      <ul className="gtrack" aria-label="Sorts à surveiller">
        <li className="gtrack__label" aria-hidden="true">
          À surveiller
        </li>
        {sheet.track.map((t) => {
          const spell = t.key === 'P' ? undefined : kit?.spells.find((s) => s.key === t.key)
          const name = t.key === 'P' ? kit?.passive.name : spell?.name
          const cooldown = formatCooldown(spell?.cooldown)
          return (
            <li key={t.key} title={t.why}>
              <SpellKey kit={kit} spellKey={t.key} />
              {/* Sans le kit (pas encore synchronisé), la touche seule suffit. */}
              {(name ?? (t.key === 'P' ? 'Passif' : null)) && <span className="gtrack__name">{name ?? 'Passif'}</span>}
              {cooldown && <span className="gtrack__cd num">{cooldown}</span>}
            </li>
          )
        })}
      </ul>
    </>
  )
}

// ───────────────────────────── fin de la game ──────────────────────────────

/** Le résultat en un toucher, puis le débrief express, sans quitter le mode en game. */
function GameEnd({ me, lane }: { me: string; lane: LaneEntry[] }) {
  const logger = useGameLogger(me, enemiesOf(lane))
  const [last, setLast] = useState<{ n: number; win: boolean } | null>(null)
  const log = (win: boolean) => {
    logger.log(win)
    setLast({ n: (last?.n ?? 0) + 1, win })
  }
  return (
    <section className="gend" aria-labelledby="gend-title">
      <h2 id="gend-title" className="gend__title">
        Fin de la game
      </h2>
      <div className="result__buttons">
        <button type="button" className="result__btn result__btn--win" onClick={() => log(true)}>
          <span className={last?.win ? 'result__icon is-pop' : 'result__icon'} key={`w${last?.win ? last.n : 0}`}>
            <Icon name="check" />
          </span>
          Victoire
        </button>
        <button type="button" className="result__btn result__btn--loss" onClick={() => log(false)}>
          <span className={last && !last.win ? 'result__icon is-pop' : 'result__icon'} key={`l${last && !last.win ? last.n : 0}`}>
            <Icon name="cross" />
          </span>
          Défaite
        </button>
      </div>
      {logger.dialog}
    </section>
  )
}

// ───────────────────────────── horloge de la partie ────────────────────────

function ClockButton() {
  const state = useTimers()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [invalid, setInvalid] = useState(false)
  const now = useNow(1000, state.clock !== null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const seconds = parseClock(value)
    if (seconds === null) {
      setInvalid(true)
      return
    }
    timersStore.update((s) => setClock(s, seconds, Date.now()))
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        className={`game__clock${state.clock ? ' is-set' : ''}`}
        onClick={() => {
          setValue(state.clock ? formatClock(gameTimeAt(state.clock, Date.now())) : '')
          setInvalid(false)
          setOpen(true)
        }}
        aria-label={state.clock ? `Temps de jeu ${formatClock(gameTimeAt(state.clock, now))}, modifier` : "Régler l'horloge de la partie"}
      >
        <Icon name="clock" size={1.125} />
        <span className="num">{state.clock ? formatClock(gameTimeAt(state.clock, now)) : 'Horloge'}</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Horloge de la partie">
        <form className="stack" onSubmit={submit}>
          <p className="muted">
            Tape le temps affiché en jeu, une seule fois. Chaque chrono indiquera alors à quelle minute le sort revient, et tu pourras copier le
            texte pour le chat.
          </p>
          <label className={`field clockfield${invalid ? ' is-invalid' : ''}`}>
            <span className="sr-only">Temps de jeu actuel (minutes:secondes)</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="12:30"
              value={value}
              autoFocus
              onChange={(e) => {
                setValue(e.target.value)
                setInvalid(false)
              }}
              aria-invalid={invalid}
            />
          </label>
          {invalid && (
            <p className="c-danger small" role="alert">
              Écris le temps comme en jeu : 12:30 ou 1230.
            </p>
          )}
          <div className="row">
            <Button variant="primary" type="submit" className="grow">
              Régler
            </Button>
            {state.clock && (
              <Button
                variant="ghost"
                onClick={() => {
                  timersStore.update(clearClock)
                  setOpen(false)
                }}
              >
                Retirer
              </Button>
            )}
          </div>
        </form>
      </Dialog>
    </>
  )
}

// ───────────────────────────── chronos des sorts d'invocateur ──────────────

function SummonerTimers() {
  const state = useTimers()
  const running = Object.keys(state.timers).length > 0
  const now = useNow(250, running)
  const [pickedTimer, setSelected] = useState<TimerId | null>(null)
  const [editing, setEditing] = useState<LaneRoleId | null>(null)
  const signaled = useRef(new Set<string>())

  // Fin d'un chrono : vibration et bip s'ils sont activés (le flash est en CSS), puis nettoyage après quelques secondes.
  useEffect(() => {
    let finished = false
    for (const [id, timer] of Object.entries(state.timers)) {
      const mark = `${id}@${timer.startedAt}`
      if (isDone(timer, now) && !signaled.current.has(mark)) {
        signaled.current.add(mark)
        // Un chrono déjà terminé au chargement de la page ne doit pas faire vibrer.
        if (now - timer.endsAt < 2000) finished = true
      }
    }
    if (finished) {
      buzz(HAPTIC.done)
      beep()
    }
    const pruned = pruneFinished(state, now)
    if (pruned !== state) timersStore.set(pruned)
  }, [now, state])

  // Le menu d'un chrono se ferme tout seul quand le chrono se termine ou disparaît.
  const picked = pickedTimer ? state.timers[pickedTimer] : undefined
  const selected = pickedTimer && picked && !isDone(picked, now) ? pickedTimer : null

  const newGame = () => {
    const previous = state
    timersStore.set(resetTimers())
    setSelected(null)
    setEditing(null)
    toast('Chronos et horloge remis à zéro', { action: { label: 'Annuler', run: () => timersStore.set(previous) } })
  }

  return (
    <section className="timers" aria-labelledby="timers-title">
      <div className="timers__head">
        <h2 id="timers-title">Sorts d'invocateur adverses</h2>
        <button type="button" className="text-link small" onClick={newGame}>
          Nouvelle game
        </button>
      </div>
      <p className="timers__help">Touche un sort quand tu le vois partir. Appui long pour annuler.</p>
      <div className="timers__rows">
        {LANE_ROLES.map((role) => (
          <TimerRow
            key={role}
            role={role}
            state={state}
            now={now}
            selected={selected}
            onSelect={setSelected}
            editing={editing === role}
            onEdit={(open) => {
              setEditing(open ? role : null)
              setSelected(null)
            }}
          />
        ))}
      </div>
    </section>
  )
}

interface TimerRowProps {
  role: LaneRoleId
  state: TimersState
  now: number
  selected: TimerId | null
  onSelect: (id: TimerId | null) => void
  editing: boolean
  onEdit: (open: boolean) => void
}

function TimerRow({ role, state, now, selected, onSelect, editing, onEdit }: TimerRowProps) {
  const row = state.rows[role]
  const haste = rowHaste(row)
  const selectedSlot = ([0, 1] as const).find((slot) => selected === timerId(role, slot))

  return (
    <div className={`trow${editing ? ' is-editing' : ''}`}>
      <div className="trow__main">
        <span className="trow__role">
          {ROLE_LABELS[role]}
          {haste > 0 && <span className="trow__haste num">+{haste}</span>}
        </span>
        {([0, 1] as const).map((slot) => (
          <TimerSlot key={slot} role={role} slot={slot} state={state} now={now} selected={selected === timerId(role, slot)} onSelect={onSelect} />
        ))}
        <IconButton icon="more" label={`Sorts et hâte : ${ROLE_LABELS[role]}`} aria-expanded={editing} onClick={() => onEdit(!editing)} />
      </div>

      {selectedSlot !== undefined && <TimerMenu role={role} slot={selectedSlot} state={state} onDone={() => onSelect(null)} />}

      {editing && (
        <div className="trow__panel">
          {([0, 1] as const).map((slot) => (
            <div className="trow__pick" key={slot} role="group" aria-label={`Sort ${slot + 1} : ${ROLE_LABELS[role]}`}>
              <span className="trow__picklabel">Sort {slot + 1}</span>
              <div className="trow__options">
                {SUMMONER_KEYS.map((key) => (
                  <button
                    type="button"
                    key={key}
                    className="chip"
                    aria-pressed={row.spells[slot] === key}
                    onClick={() => timersStore.update((s) => setSpell(s, role, slot, key))}
                  >
                    {summonerName(key)}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="trow__pick" role="group" aria-label="Hâte des sorts d'invocateur">
            <span className="trow__picklabel">Hâte</span>
            <div className="trow__options">
              <button type="button" className="chip" aria-pressed={row.boots} onClick={() => timersStore.update((s) => setHaste(s, role, { boots: !row.boots }))}>
                Bottes de lucidité
              </button>
              <button type="button" className="chip" aria-pressed={row.cosmic} onClick={() => timersStore.update((s) => setHaste(s, role, { cosmic: !row.cosmic }))}>
                Savoir cosmique
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

interface TimerSlotProps {
  role: LaneRoleId
  slot: Slot
  state: TimersState
  now: number
  selected: boolean
  onSelect: (id: TimerId | null) => void
}

function TimerSlot({ role, slot, state, now, selected, onSelect }: TimerSlotProps) {
  const id = timerId(role, slot)
  const spell: SummonerKey = state.rows[role].spells[slot]
  const timer = state.timers[id]
  const name = summonerName(spell)
  const base = baseCooldown(spell, INDEX.summoners)
  const press = useRef<{ timeout: ReturnType<typeof setTimeout> | null; fired: boolean }>({ timeout: null, fired: false })

  const cancelPress = () => {
    if (press.current.timeout) clearTimeout(press.current.timeout)
    press.current.timeout = null
  }
  const onPointerDown = () => {
    press.current.fired = false
    if (!timer) return
    cancelPress()
    press.current.timeout = setTimeout(() => {
      press.current.fired = true
      timersStore.update((s) => clearTimer(s, id))
      buzz(HAPTIC.cancel)
      onSelect(null)
    }, LONG_PRESS_MS)
  }
  const onClick = () => {
    if (press.current.fired) {
      press.current.fired = false
      return
    }
    if (!timer) {
      timersStore.update((s) => startTimer(s, role, slot, base, Date.now()))
      buzz(HAPTIC.start)
      primeBeep()
      return
    }
    if (isDone(timer, now)) {
      timersStore.update((s) => clearTimer(s, id))
      return
    }
    onSelect(selected ? null : id)
  }

  const done = timer !== undefined && isDone(timer, now)
  const soon = timer !== undefined && isSoon(timer, now)
  const fresh = timer !== undefined && !done && now - timer.startedAt < JUST_STARTED_MS
  const left = timer ? remainingSec(timer, now) : 0
  const ready = timer && state.clock ? formatClock(readyGameTime(timer, state.clock)) : null
  const label = !timer
    ? `${name}, ${ROLE_LABELS[role]} : lancer le chrono`
    : done
      ? `${name}, ${ROLE_LABELS[role]} : de nouveau disponible`
      : `${name}, ${ROLE_LABELS[role]} : ${soon ? 'bientôt de retour, ' : ''}encore ${formatCountdown(left)}${ready ? `, retour à ${ready}` : ''}`

  return (
    <button
      type="button"
      className={`tslot${timer ? (done ? ' is-done' : ' is-running') : ''}${soon ? ' is-soon' : ''}${selected ? ' is-selected' : ''}`}
      aria-label={label}
      aria-expanded={timer && !done ? selected : undefined}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!timer ? (
        <>
          <span className="tslot__name">{name}</span>
          <span className="tslot__sub num">
            {/* Une icône absente ou qui ne se charge pas disparaît : le nom et la durée suffisent. */}
            <GameIcon kind="summoners" id={spell} optional />
            {formatClock(Math.ceil(effectiveCooldown(base, rowHaste(state.rows[role]))))}
          </span>
        </>
      ) : done ? (
        <>
          <span className="tslot__time">Dispo</span>
          <span className="tslot__sub">{name}</span>
        </>
      ) : (
        <>
          {/* Le temps qui reste, en fond qui se vide de droite à gauche. */}
          <span className="tslot__fill" style={{ transform: `scaleX(${1 - progress(timer, now)})` }} />
          <span className="tslot__time num">{formatCountdown(left)}</span>
          {/* L'heure de retour passe avant le nom : c'est elle qu'on annonce dans le chat. */}
          <span className="tslot__sub">
            {ready && <strong className="num">à {ready} · </strong>}
            {name}
          </span>
          {fresh && <span className="tslot__flash" />}
        </>
      )}
    </button>
  )
}

/** Actions d'un chrono en cours : −10 s, remise à zéro, texte pour le chat. */
function TimerMenu({ role, slot, state, onDone }: { role: LaneRoleId; slot: Slot; state: TimersState; onDone: () => void }) {
  const id = timerId(role, slot)
  const timer = state.timers[id]
  if (!timer) return null
  const spell = state.rows[role].spells[slot]
  const text = state.clock ? chatText(role, spell, readyGameTime(timer, state.clock)) : null

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      toast(`Copié : ${text}`)
    } catch {
      toast(text)
    }
    onDone()
  }

  return (
    <div className="tmenu" role="group" aria-label={`Chrono ${summonerName(spell)} ${ROLE_LABELS[role]}`}>
      <Button
        onClick={() => {
          timersStore.update((s) => adjustTimer(s, id, -10, Date.now()))
          buzz(HAPTIC.tap)
        }}
      >
        −10 s
      </Button>
      <Button
        onClick={() => {
          timersStore.update((s) => clearTimer(s, id))
          buzz(HAPTIC.cancel)
          onDone()
        }}
      >
        Remettre à zéro
      </Button>
      {text ? (
        <Button icon="copy" onClick={() => void copy()}>
          {text}
        </Button>
      ) : (
        <span className="tmenu__hint">Règle l'horloge pour copier le texte du chat.</span>
      )}
    </div>
  )
}

// ───────────────────────────── écran allumé ────────────────────────────────

/** Garde l'écran allumé tant que le mode en game est affiché. Silencieux si l'API manque. */
function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const request = async () => {
      if (stopped || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (stopped) void lock.release().catch(() => undefined)
      } catch {
        // refusé (batterie faible, onglet en arrière-plan…) : on continue sans
      }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release().catch(() => undefined)
    }
  }, [])
}
