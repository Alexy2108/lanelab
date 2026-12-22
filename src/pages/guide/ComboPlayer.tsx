/**
 * Combo en plein écran : la condition en haut, puis chaque étape l'une après l'autre (icône du sort,
 * de l'invocateur, de l'objet, ou geste écrit en clair), avec lecture, pas à pas et rejouer.
 * En mouvement réduit : la suite numérotée, fixe. Chargé au premier combo ouvert.
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { championName, findItem, summonerName } from '../../app/content.ts'
import { buzz, HAPTIC, reducedMotion } from '../../app/motion.ts'
import { GameIcon, SpellKey } from '../../components/ChampionIcon.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Txt } from '../../components/SpellText.tsx'
import { IconButton } from '../../components/ui.tsx'
import type { SlimKit } from '../../data/app-types.ts'
import type { Combo } from '../../data/schema.ts'
import { parseCombo } from '../../lib/combo.ts'
import type { ComboStep } from '../../lib/combo.ts'
import './combo.css'

/** Temps passé sur chaque étape en lecture : assez pour lire le nom, assez court pour sentir l'enchaînement. */
const STEP_MS = 1100
const START_MS = 450

const isItem = (name: string) => findItem(name) !== undefined
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function stepName(step: ComboStep, kit: SlimKit | undefined): string {
  switch (step.kind) {
    case 'spell': {
      const name = step.key === 'P' ? kit?.passive.name : kit?.spells.find((s) => s.key === step.key)?.name
      return `${step.key}${step.recast ?? ''}${name ? ` · ${name}` : ''}`
    }
    case 'auto':
      return step.many ? 'Attaques de base' : 'Attaque de base'
    case 'summoner':
      return summonerName(step.id)
    case 'item':
      return step.name
    case 'move':
      return cap(step.text)
  }
}

const stepNote = (step: ComboStep): string | undefined => (step.kind === 'move' ? undefined : step.note)

/** Épée stylisée : l'attaque de base. */
const SWORD = <path d="M20 4v4l-9 9-4-4 9-9zM5.5 11.5l7 7M8 16l-4 4" />
/** Trajet fléché : un déplacement ou un placement. */
const STEPS = <path d="M4 19.5c4.5 0 5.5-3.5 7.5-6.5s3.5-5 8-5.5M15.5 4.5l4 3-3 4" />

function StepGlyph({ step, kit, size }: { step: ComboStep; kit: SlimKit | undefined; size: number }) {
  const style = { '--s': `${size}rem` } as CSSProperties
  if (step.kind === 'spell')
    return (
      <span className="cglyph cglyph--spell" style={style}>
        <SpellKey kit={kit} spellKey={step.key} size={size} />
        {step.recast && <span className="cglyph__recast num">{step.recast}</span>}
      </span>
    )
  if (step.kind === 'summoner' || step.kind === 'item')
    return (
      <span className="cglyph cglyph--img" style={style}>
        <GameIcon kind={step.kind === 'item' ? 'items' : 'summoners'} id={step.kind === 'item' ? findItem(step.name)?.id : step.id} />
      </span>
    )
  return (
    <span className={`cglyph cglyph--${step.kind}`} style={style}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {step.kind === 'auto' ? SWORD : STEPS}
      </svg>
    </span>
  )
}

interface PlayerProps {
  combo: Combo
  kit: SlimKit | undefined
  champion: string
  onClose: () => void
}

export default function ComboPlayer({ combo, kit, champion, onClose }: PlayerProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [still] = useState(reducedMotion)
  const steps = parseCombo(combo.keys, isItem)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(!still)
  const [started, setStarted] = useState(false)
  const last = steps.length - 1
  const step = steps[index]!

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  // Lecture : un court temps avant la première étape, puis une étape par tic, arrêt sur la dernière.
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(
      () => {
        if (!started) setStarted(true)
        else if (index < last) setIndex(index + 1)
        if (started && index + 1 >= last) setPlaying(false)
        if (!started && last === 0) setPlaying(false)
      },
      started ? STEP_MS : START_MS,
    )
    return () => clearTimeout(timer)
  }, [playing, started, index, last])

  const go = (to: number) => {
    buzz(HAPTIC.tap)
    setStarted(true)
    setPlaying(false)
    setIndex(Math.max(0, Math.min(last, to)))
  }
  const toggle = () => {
    buzz(HAPTIC.tap)
    if (playing) return setPlaying(false)
    if (index >= last) setIndex(0)
    setStarted(index < last)
    setPlaying(true)
  }
  const onKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (still) return
    if (e.key === 'ArrowRight') go(index + 1)
    else if (e.key === 'ArrowLeft') go(index - 1)
    else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle()
    else return
    e.preventDefault()
  }
  const atEnd = index >= last && !playing

  return (
    <dialog
      ref={ref}
      className="comboplay"
      aria-labelledby="comboplay-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={onKey}
    >
      <div className="comboplay__panel">
        <header className="comboplay__head">
          <div className="grow">
            <p className="comboplay__eyebrow">Combo de {championName(champion)}</p>
            <h2 id="comboplay-title">{combo.name}</h2>
          </div>
          <IconButton icon="close" label="Fermer" onClick={onClose} />
        </header>

        <div className="comboplay__when">
          <span className="comboplay__label">Quand</span>
          <p>
            <Txt>{combo.when}</Txt>
          </p>
        </div>

        {still ? (
          <ol className="comboplay__list">
            {steps.map((s, i) => (
              <li key={i}>
                <span className="comboplay__n num">{i + 1}</span>
                <StepGlyph step={s} kit={kit} size={2.5} />
                <span className="grow">
                  <span className="comboplay__lname">{stepName(s, kit)}</span>
                  {stepNote(s) && <span className="comboplay__lnote">{stepNote(s)}</span>}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <>
            <div className="comboplay__stage">
              <div className={`comboplay__big${started ? '' : ' is-waiting'}`} key={`${index}-${started}`}>
                <StepGlyph step={step} kit={kit} size={5.5} />
              </div>
              <p className="comboplay__count num" aria-hidden="true">
                {index + 1} / {steps.length}
              </p>
              <p className="comboplay__name" aria-live="polite">
                <span className="sr-only">
                  Étape {index + 1} sur {steps.length} :{' '}
                </span>
                {stepName(step, kit)}
                {stepNote(step) && <span className="comboplay__stepnote">{stepNote(step)}</span>}
              </p>
            </div>

            <ol className="comboplay__trail" aria-label="Toutes les étapes">
              {steps.map((s, i) => (
                <li key={i} className={i < index ? 'is-done' : i === index ? 'is-now' : undefined}>
                  <button type="button" onClick={() => go(i)} aria-label={`Étape ${i + 1} : ${stepName(s, kit)}`} aria-current={i === index ? 'step' : undefined}>
                    <StepGlyph step={s} kit={kit} size={2} />
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}

        {combo.note && <p className="comboplay__note">
            <Txt>{combo.note}</Txt>
          </p>}

        {!still && (
          <div className="comboplay__controls">
            <button type="button" className="icon-btn comboplay__nav" aria-label="Étape précédente" disabled={index === 0} onClick={() => go(index - 1)}>
              <Icon name="chevronRight" size={1.375} className="flip-x" />
            </button>
            <button type="button" className="btn btn--primary comboplay__play" onClick={toggle}>
              <Icon name={playing ? 'pause' : atEnd ? 'refresh' : 'play'} size={1.25} />
              {playing ? 'Pause' : atEnd ? 'Rejouer' : 'Lecture'}
            </button>
            <button type="button" className="icon-btn comboplay__nav" aria-label="Étape suivante" disabled={index >= last} onClick={() => go(index + 1)}>
              <Icon name="chevronRight" size={1.375} />
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}
