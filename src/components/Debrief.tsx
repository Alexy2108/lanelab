/**
 * Débrief express : juste après une partie, 1 à 3 erreurs en un toucher chacune, une ligne
 * facultative, « Objectif tenu ? » s'il y en avait un, et les LP si on veut. Passer prend un toucher.
 */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { championName, roleOf } from '../app/content.ts'
import { buzz, HAPTIC } from '../app/motion.ts'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { errorTagsFor, findGoal, isErrorTag, MAX_ERRORS, positiveTags } from '../data/coaching.ts'
import { typo } from '../lib/format.ts'
import { DEBRIEF_NOTE_MAX, deleteGame, liveRanks, rankForGame, restoreGame, setDebrief, setRank } from '../lib/state.ts'
import type { GameRecord, StoredState } from '../lib/state.ts'
import { Icon } from './Icon.tsx'
import { RankInput } from './RankInput.tsx'
import type { RankValue } from './RankInput.tsx'
import { Button, Dialog } from './ui.tsx'

const enemyNames = (game: GameRecord): string =>
  (['mid', 'adc', 'support'] as const).flatMap((role) => (game.enemies[role] ? [championName(game.enemies[role])] : [])).join(' et ')

/** Dernier rang noté, sinon Or IV à 0 LP : le point de départ du joueur. */
function startRank(state: StoredState, gameId: string): RankValue {
  const own = rankForGame(state, gameId)
  if (own) return { tier: own.tier, div: own.div, lp: own.lp }
  const last = liveRanks(state).at(-1)
  return last ? { tier: last.tier, div: last.div, lp: last.lp } : { tier: 'gold', div: 4, lp: 0 }
}

interface DebriefProps {
  /** Partie à débriefer ; null : fermé. */
  gameId: string | null
  onClose: () => void
  /** La partie vient d'être enregistrée : on peut encore l'annuler d'ici. */
  fresh?: boolean
}

export function DebriefDialog({ gameId, onClose, fresh = false }: DebriefProps) {
  const state = useAppState()
  const game = gameId ? state.games[gameId] : undefined
  // Le contenu reste affiché pendant que la feuille redescend : on garde la dernière partie ouverte.
  const [shown, setShown] = useState<GameRecord | undefined>(game)
  if (game && game !== shown && game.id !== shown?.id) setShown(game)
  const current = game ?? shown
  const open = gameId !== null && game !== undefined && !game.deleted

  const skip = () => {
    onClose()
    if (fresh && current) {
      const id = current.id
      toast(current.win ? 'Victoire enregistrée' : 'Défaite enregistrée', {
        action: { label: 'Annuler', run: () => act((s, now) => deleteGame(s, id, now)) },
      })
    }
  }

  return (
    <Dialog open={open} onClose={skip} title="Débrief express">
      {current && (
        <DebriefForm
          key={current.id}
          game={current}
          fresh={fresh}
          start={startRank(state, current.id)}
          hasRank={rankForGame(state, current.id) !== undefined}
          onDone={onClose}
          onSkip={skip}
        />
      )}
    </Dialog>
  )
}

interface FormProps {
  game: GameRecord
  fresh: boolean
  start: RankValue
  /** Un rang est déjà noté pour cette partie : la saisie est ouverte d'emblée. */
  hasRank: boolean
  onDone: () => void
  onSkip: () => void
}

function DebriefForm({ game, fresh, start, hasRank, onDone, onSkip }: FormProps) {
  const role = roleOf(game.me) ?? 'mid'
  const errors = errorTagsFor(role)
  const positives = positiveTags()
  const goal = findGoal(game.goal)
  const [tags, setTags] = useState<string[]>(game.tags ?? [])
  const [note, setNote] = useState(game.note ?? '')
  const [kept, setKept] = useState<boolean | undefined>(game.goalKept)
  const [rankOpen, setRankOpen] = useState(hasRank)
  const [rank, setRankValue] = useState<RankValue>(start)
  const chosenErrors = tags.filter(isErrorTag)
  const full = chosenErrors.length >= MAX_ERRORS

  const toggle = (id: string) => {
    buzz(HAPTIC.tap)
    setTags(tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id])
  }
  const save = (e?: FormEvent) => {
    e?.preventDefault()
    act((s, now) => {
      let next = setDebrief(s, game.id, { tags, note, goalKept: kept }, now)
      if (rankOpen) next = setRank(next, { ...rank, gameId: game.id, ts: game.ts }, now)
      return next
    })
    buzz(HAPTIC.tap)
    toast(fresh ? `${game.win ? 'Victoire' : 'Défaite'} et débrief enregistrés` : 'Débrief enregistré')
    onDone()
  }
  const cancelGame = () => {
    act((s, now) => deleteGame(s, game.id, now))
    buzz(HAPTIC.cancel)
    onDone()
    toast('Partie retirée', { action: { label: 'Annuler', run: () => act((s, now) => restoreGame(s, game.id, now)) } })
  }

  return (
    <form className="debrief" onSubmit={save}>
      <p className="debrief__game">
        <span className={`wl ${game.win ? 'wl--w' : 'wl--l'}`}>{game.win ? 'V' : 'D'}</span>
        <span className="grow">
          {game.win ? 'Victoire' : 'Défaite'} contre {enemyNames(game) || 'ton adversaire'}
        </span>
        {fresh && (
          <button type="button" className="text-link small" onClick={cancelGame}>
            Annuler la partie
          </button>
        )}
      </p>

      {goal && (
        <fieldset className="debrief__block">
          <legend className="debrief__label">Objectif tenu ?</legend>
          <p className="debrief__goal">{typo(goal.text)}</p>
          <div className="debrief__yesno">
            <button type="button" className="dchip dchip--yes" aria-pressed={kept === true} onClick={() => setKept(kept === true ? undefined : true)}>
              <Icon name="check" size={1.125} />
              Oui
            </button>
            <button type="button" className="dchip dchip--no" aria-pressed={kept === false} onClick={() => setKept(kept === false ? undefined : false)}>
              <Icon name="cross" size={1.125} />
              Non
            </button>
          </div>
        </fieldset>
      )}

      <fieldset className="debrief__block">
        <legend className="debrief__label">
          Tes erreurs <span className="debrief__count num">{chosenErrors.length} / {MAX_ERRORS}</span>
        </legend>
        <div className="debrief__chips">
          {errors.map((tag) => {
            const on = tags.includes(tag.id)
            return (
              <button type="button" key={tag.id} className="dchip" aria-pressed={on} disabled={!on && full} onClick={() => toggle(tag.id)}>
                {typo(tag.label)}
              </button>
            )
          })}
        </div>
        <div className="debrief__chips debrief__chips--plus">
          {positives.map((tag) => (
            <button type="button" key={tag.id} className="dchip dchip--plus" aria-pressed={tags.includes(tag.id)} onClick={() => toggle(tag.id)}>
              <Icon name="check" size={1} />
              {typo(tag.label)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="debrief__note">
        <span className="sr-only">Une ligne pour toi, facultatif</span>
        <input
          className="input"
          maxLength={DEBRIEF_NOTE_MAX}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Une ligne pour toi (facultatif)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      {rankOpen ? (
        <div className="debrief__block">
          <p className="debrief__label">Ton rang après la partie</p>
          <RankInput value={rank} onChange={setRankValue} />
        </div>
      ) : (
        <button type="button" className="text-link small debrief__lp" onClick={() => setRankOpen(true)}>
          Noter mes LP (facultatif)
        </button>
      )}

      <div className="debrief__actions">
        <Button variant="primary" type="submit" className="grow">
          Enregistrer
        </Button>
        <Button variant="ghost" onClick={onSkip}>
          {fresh ? 'Passer' : 'Annuler'}
        </Button>
      </div>
    </form>
  )
}
