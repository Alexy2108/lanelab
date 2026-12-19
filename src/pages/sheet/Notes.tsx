/** « Mes notes » : le carnet du joueur pour un matchup, sous la fiche et (replié) en mode en game. */
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { INDEX, championName } from '../../app/content.ts'
import { buzz, HAPTIC } from '../../app/motion.ts'
import { act, useAppState } from '../../app/stores.ts'
import { toast } from '../../app/toast.ts'
import { ChampionIcon } from '../../components/ChampionIcon.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Button, IconButton } from '../../components/ui.tsx'
import { isOlderPatch } from '../../lib/coach.ts'
import { formatDay, typo } from '../../lib/format.ts'
import type { LaneEntry } from '../../lib/lane.ts'
import { addNote, deleteNote, editNote, matchupKey, NOTE_MAX, notesFor, parseMatchupKey, restoreNote } from '../../lib/state.ts'
import type { Note } from '../../lib/state.ts'

/** Zone de texte qui grandit avec son contenu (jusqu'à une limite, puis défile). */
function AutoText({ value, onChange, onSubmit, label, placeholder, autoFocus }: {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  label: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`
  }, [value])
  useEffect(() => {
    if (!autoFocus) return
    const el = ref.current
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [autoFocus])
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl ou Cmd + Entrée : enregistrer sans quitter le clavier.
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      onSubmit()
    }
  }
  return (
    <textarea
      ref={ref}
      className="textarea"
      rows={2}
      maxLength={NOTE_MAX}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
    />
  )
}

/** Date et patch d'une note ; « à revérifier » si elle date d'un patch plus ancien que le contenu. */
function NoteMeta({ note, showEnemy }: { note: Note; showEnemy: boolean }) {
  const enemy = showEnemy ? parseMatchupKey(note.key)?.enemy : undefined
  const old = isOlderPatch(note.patch, INDEX.patch)
  return (
    <p className="noteitem__meta">
      {enemy && (
        <span className="noteitem__who">
          <ChampionIcon id={enemy} size={1.125} />
          {championName(enemy)}
        </span>
      )}
      <span>{formatDay(note.ts)}</span>
      {note.patch && <span className={`num${old ? ' noteitem__old' : ''}`}>patch {note.patch}</span>}
    </p>
  )
}

function NoteItem({ note, showEnemy }: { note: Note; showEnemy: boolean }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(note.text)
  const save = () => {
    act((s, now) => editNote(s, note.id, draft, now))
    setEditing(false)
    if (!draft.trim()) toast('Note supprimée', { action: { label: 'Annuler', run: () => act((s, now) => restoreNote(s, note.id, now)) } })
  }
  const remove = () => {
    act((s, now) => deleteNote(s, note.id, now))
    buzz(HAPTIC.tap)
    toast('Note supprimée', { action: { label: 'Annuler', run: () => act((s, now) => restoreNote(s, note.id, now)) } })
  }
  if (editing)
    return (
      <li className="noteitem is-editing">
        <AutoText value={draft} onChange={setDraft} onSubmit={save} label="Modifier la note" autoFocus />
        <div className="noteitem__actions">
          <Button variant="primary" onClick={save}>
            Enregistrer
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(note.text)
              setEditing(false)
            }}
          >
            Annuler
          </Button>
        </div>
      </li>
    )
  return (
    <li className="noteitem">
      <div className="grow">
        <p className="noteitem__text">{typo(note.text)}</p>
        <NoteMeta note={note} showEnemy={showEnemy} />
      </div>
      <IconButton
        icon="edit"
        label="Modifier la note"
        onClick={() => {
          setDraft(note.text)
          setEditing(true)
        }}
      />
      <IconButton icon="trash" label="Supprimer la note" onClick={remove} />
    </li>
  )
}

/** Le carnet d'une lane : les notes de chaque adversaire, et de quoi en écrire une. */
export function NotesPanel({ me, lane }: { me: string; lane: LaneEntry[] }) {
  const state = useAppState()
  const keys = lane.map((l) => matchupKey(me, l.role, l.enemy))
  const notes = notesFor(state, keys)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [target, setTarget] = useState(keys[0]!)
  const titleId = useId()
  const duo = lane.length > 1
  const names = lane.map((l) => championName(l.enemy)).join(' et ')

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (!text.trim()) return
    act((s, now) => addNote(s, { key: target, text, patch: INDEX.patch }, now))
    buzz(HAPTIC.tap)
    setText('')
    setOpen(false)
    toast('Note ajoutée')
  }

  return (
    <section className="notes" aria-labelledby={titleId}>
      <div className="section-title">
        <h2 id={titleId}>Mes notes</h2>
        {notes.length > 0 && <small className="num">{notes.length}</small>}
      </div>
      {notes.length > 0 && (
        <ul className="notes__list">
          {notes.map((note) => (
            <NoteItem key={note.id} note={note} showEnemy={duo} />
          ))}
        </ul>
      )}
      {open ? (
        <form className="notes__form" onSubmit={submit}>
          {duo && (
            <div className="notes__target" role="group" aria-label="Note sur">
              {lane.map((l, i) => (
                <button type="button" key={l.role} className="chip" aria-pressed={target === keys[i]} onClick={() => setTarget(keys[i]!)}>
                  <ChampionIcon id={l.enemy} size={1.25} />
                  {championName(l.enemy)}
                </button>
              ))}
            </div>
          )}
          <AutoText
            value={text}
            onChange={setText}
            onSubmit={() => submit()}
            label="Nouvelle note"
            placeholder={`Ce que tu veux retenir contre ${duo ? championName(parseMatchupKey(target)!.enemy) : names}`}
            autoFocus
          />
          <div className="noteitem__actions">
            <Button variant="primary" type="submit" disabled={!text.trim()}>
              Ajouter
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setText('')
                setOpen(false)
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      ) : (
        <button type="button" className="notes__add" onClick={() => setOpen(true)}>
          <Icon name="plus" size={1.125} />
          {notes.length > 0 ? 'Ajouter une note' : `Écrire une note sur ${names}`}
        </button>
      )}
      {notes.length === 0 && !open && <p className="muted small notes__hint">Tes notes restent sur cet appareil et s'affichent aussi en mode en game.</p>}
    </section>
  )
}

/** Notes d'une lane en mode en game : repliées, un toucher pour les relire. */
export function GameNotes({ me, lane }: { me: string; lane: LaneEntry[] }) {
  const state = useAppState()
  const notes = notesFor(state, lane.map((l) => matchupKey(me, l.role, l.enemy)))
  const [open, setOpen] = useState(false)
  const id = useId()
  if (notes.length === 0) return null
  return (
    <section className={`gnotes${open ? ' is-open' : ''}`}>
      <button type="button" className="gnotes__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="edit" size={1} />
        <span className="grow">Mes notes</span>
        <span className="gnotes__count num">{notes.length}</span>
        <Icon name="chevronDown" size={1.125} className="gnotes__chevron" />
      </button>
      <div id={id} className="gnotes__body" hidden={!open}>
        <ul>
          {notes.map((note) => (
            <li key={note.id}>
              {lane.length > 1 && <strong>{championName(parseMatchupKey(note.key)?.enemy ?? '')} : </strong>}
              {typo(note.text)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
