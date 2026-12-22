/** Petits composants d'interface partagés. */
import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { reducedMotion, useStagger } from '../app/motion.ts'
import type { DifficultyLevel } from '../data/app-types.ts'
import { DIFFICULTY_LABELS } from '../data/constants.ts'
import { Icon } from './Icon.tsx'
import { Txt } from './SpellText.tsx'
import type { IconName } from './Icon.tsx'
import { typo } from '../lib/format.ts'

// ───────────────────────────── boutons ─────────────────────────────────────

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName
  /** Obligatoire : un bouton-icône n'a pas de texte visible. */
  label: string
  filled?: boolean
  active?: boolean
}

export function IconButton({ icon, label, filled, active, className = '', ...rest }: IconButtonProps) {
  return (
    <button type="button" className={`icon-btn${active ? ' is-active' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} filled={filled ?? false} />
    </button>
  )
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'soft' | 'ghost' | 'danger'
  icon?: IconName
  block?: boolean
}

export function Button({ variant = 'soft', icon, block, className = '', children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`btn btn--${variant}${block ? ' btn--block' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={1.125} />}
      {children}
    </button>
  )
}

// ───────────────────────────── difficulté ──────────────────────────────────

/**
 * Échelle de difficulté en 5 crans : des barres de hauteur croissante, lisibles
 * sans la couleur, avec le libellé pour les lecteurs d'écran.
 */
export function DifficultyMark({ level }: { level: DifficultyLevel }) {
  return (
    <span className={`diff diff--${level}`} role="img" aria-label={`Difficulté ${level} sur 5 : ${DIFFICULTY_LABELS[level]}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= level ? 'on' : undefined} />
      ))}
    </span>
  )
}

/** `fill` : les barres montent une à une à l'affichage (en-tête de fiche). */
export function DifficultyPill({ level, fill = false }: { level: DifficultyLevel; fill?: boolean }) {
  return (
    <span className={`pill diff-pill diff--${level}`}>
      <span className={`diff diff--${level}${fill ? ' diff--fill' : ''}`} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= level ? 'on' : undefined} />
        ))}
      </span>
      {DIFFICULTY_LABELS[level]}
      <span className="sr-only"> (difficulté {level} sur 5)</span>
    </span>
  )
}

export const DraftBadge = () => <span className="badge badge--draft">Brouillon</span>

// ───────────────────────────── touches ─────────────────────────────────────

export function KeyCap({ children }: { children: ReactNode }) {
  return <kbd className="keycap">{children}</kbd>
}

/**
 * "E → W → Q (dague) → R" : les touches en capuchons, le reste en texte. Avec le kit du champion,
 * chaque touche de sort porte son icône quand elle existe (`renderKey`, pour ne pas lier ce module aux images).
 */
export function ComboKeys({ keys, renderKey }: { keys: string; renderKey?: (key: string) => ReactNode }) {
  const steps = keys.split(/\s*(?:→|->|>)\s*/).filter((s) => s.length > 0)
  return (
    <span className="combo">
      {steps.map((step, i) => {
        const m = /^([QWERP]|AA|auto|Flash|Saut éclair|Embrasement)\b\s*(.*)$/i.exec(step)
        const key = m ? m[1]! : null
        const rest = m ? m[2]! : step
        const label = key && (/^(aa|auto)$/i.test(key) ? 'Auto' : key.length === 1 ? key.toUpperCase() : key)
        return (
          <span className="combo__step" key={i}>
            {i > 0 && <Icon name="chevronRight" size={0.875} className="combo__sep" />}
            {label && (label.length === 1 && renderKey ? renderKey(label) : <KeyCap>{label}</KeyCap>)}
            {rest && <span className="combo__note">{rest}</span>}
          </span>
        )
      })}
    </span>
  )
}

// ───────────────────────────── sections ────────────────────────────────────

export function SectionTitle({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="section-title">
      <h2 id={id}>{children}</h2>
      {aside}
    </div>
  )
}

interface CollapsibleProps {
  title: string
  open: boolean
  onToggle: (open: boolean) => void
  /** Sur grand écran, la section est toujours ouverte. */
  locked?: boolean
  count?: number
  children: ReactNode
}

export function Collapsible({ title, open, onToggle, locked = false, count, children }: CollapsibleProps) {
  const id = useId()
  const shown = locked || open
  return (
    <section className={`fold${shown ? ' is-open' : ''}${locked ? ' is-locked' : ''}`}>
      <h3 className="fold__head">
        {locked ? (
          <span className="fold__title">{title}</span>
        ) : (
          <button type="button" className="fold__btn" aria-expanded={open} aria-controls={id} onClick={() => onToggle(!open)}>
            <span className="fold__title">{title}</span>
            {count !== undefined && <span className="fold__count num">{count}</span>}
            <Icon name="chevronDown" size={1.125} className="fold__chevron" />
          </button>
        )}
      </h3>
      <div id={id} className="fold__body">
        <div className="fold__inner">{children}</div>
      </div>
    </section>
  )
}

export function EmptyState({ title, children, icon = 'info' }: { title: string; children?: ReactNode; icon?: IconName }) {
  return (
    <div className="empty">
      <Icon name={icon} size={1.75} />
      <p className="empty__title">{title}</p>
      {children && <div className="empty__text">{children}</div>}
    </div>
  )
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="loading__dot" />
      <span className="loading__dot" />
      <span className="loading__dot" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

const Bone = ({ w, h, r }: { w?: string; h?: string; r?: string }) => (
  <span className="sk" style={{ width: w, height: h, borderRadius: r }} />
)

/**
 * Silhouette du contenu pendant un chargement, à la place d'un saut : elle n'apparaît qu'après un
 * court délai (un lot déjà en cache s'affiche sans elle) et reprend la forme de ce qui arrive.
 */
export function Skeleton({ kind = 'article', label = 'Chargement…' }: { kind?: 'sheet' | 'list' | 'article' | 'lines'; label?: string }) {
  return (
    <div className={`skeleton skeleton--${kind}`} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {kind === 'sheet' && (
        <>
          <span className="skeleton__row">
            <Bone w="2.5rem" h="2.5rem" r="24%" />
            <Bone w="6rem" h="1rem" />
            <span className="grow" />
            <Bone w="9rem" h="2.75rem" />
          </span>
          <span className="skeleton__card">
            <span className="skeleton__row">
              <Bone w="4rem" h="4rem" r="24%" />
              <span className="skeleton__lines">
                <Bone w="5rem" h="0.625rem" />
                <Bone w="8rem" h="1.375rem" />
                <Bone w="10rem" h="1.25rem" r="999px" />
              </span>
            </span>
            <Bone h="0.9375rem" />
            <Bone h="0.9375rem" />
            <Bone w="62%" h="0.9375rem" />
            <Bone h="4.5rem" />
            <Bone h="4.5rem" />
          </span>
        </>
      )}
      {kind === 'list' && (
        <span className="skeleton__card skeleton__card--flush">
          {[0, 1, 2].map((i) => (
            <span className="skeleton__row" key={i}>
              <Bone w="2.5rem" h="2.5rem" r="24%" />
              <span className="skeleton__lines">
                <Bone w="38%" h="0.9375rem" />
                <Bone w="72%" h="0.75rem" />
              </span>
            </span>
          ))}
        </span>
      )}
      {kind === 'article' && (
        <>
          <Bone w="34%" h="0.75rem" />
          <Bone h="1.0625rem" />
          <Bone w="82%" h="1.0625rem" />
          <Bone h="7rem" r="var(--r-m)" />
          <Bone w="46%" h="1.1875rem" />
          <Bone h="0.9375rem" />
          <Bone h="0.9375rem" />
          <Bone w="70%" h="0.9375rem" />
        </>
      )}
      {kind === 'lines' && (
        <>
          <Bone h="1.125rem" />
          <Bone w="88%" h="1.125rem" />
          <Bone w="64%" h="1.125rem" />
        </>
      )}
    </div>
  )
}

export const SheetSkeleton = () => <Skeleton kind="sheet" label="Chargement de la fiche…" />

export function LoadError() {
  return (
    <EmptyState title="Contenu indisponible" icon="alert">
      Ce contenu n'a pas pu être chargé. Vérifie ta connexion, puis recharge la page.
    </EmptyState>
  )
}

// ───────────────────────────── choix ───────────────────────────────────────

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: ReactNode }[]
  onChange: (value: T) => void
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div className="segmented" role="group" aria-label={label} style={{ '--n': options.length, '--i': index } as CSSProperties}>
      {options.map((o) => (
        <button type="button" key={o.value} className="segmented__btn" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

interface SwitchProps {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
}

/** Interrupteur : toute la ligne est la cible du toucher. */
export function Switch({ label, hint, checked, onChange }: SwitchProps) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
      <span className="switch__text">
        <span className="switch__label">{label}</span>
        {hint && <span className="switch__hint">{typo(hint)}</span>}
      </span>
      <span className="switch__track" aria-hidden="true" />
    </button>
  )
}

// ───────────────────────────── fenêtre modale ──────────────────────────────

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

/** Durée de la sortie (voir `.dialog.is-closing`). */
const DIALOG_CLOSE_MS = 150

/** Feuille en bas d'écran sur mobile, boîte centrée sur grand écran. S'appuie sur <dialog> natif. */
export function Dialog({ open, onClose, title, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // Le contenu reste affiché le temps que la feuille redescende.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      dialog.classList.remove('is-closing')
      if (!dialog.open) dialog.showModal()
      return
    }
    if (!dialog.open || reducedMotion()) {
      if (dialog.open) dialog.close()
      setShown(false)
      return
    }
    dialog.classList.add('is-closing')
    const timer = setTimeout(() => {
      dialog.classList.remove('is-closing')
      dialog.close()
      setShown(false)
    }, DIALOG_CLOSE_MS)
    return () => clearTimeout(timer)
  }, [open])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        // Échap : même sortie animée que le bouton « Fermer ».
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {shown && (
        <div className="dialog__panel">
          <header className="dialog__head">
            <h2 id={titleId}>{title}</h2>
            <IconButton icon="close" label="Fermer" onClick={onClose} />
          </header>
          <div className="dialog__body">{children}</div>
        </div>
      )}
    </dialog>
  )
}

// ───────────────────────────── divers ──────────────────────────────────────

/** Liste bordée (`.list`) dont les lignes entrent en cascade au premier affichage. */
export function List({ as: Tag = 'div', label, children }: { as?: 'div' | 'ul'; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useStagger(ref)
  return (
    <Tag className="list" aria-label={label} ref={ref as never}>
      {children}
    </Tag>
  )
}

/** Liste à puces sobre. */
export function Bullets({ items, tone }: { items: readonly string[]; tone?: 'bad' | 'good' }) {
  return (
    <ul className={`bullets${tone ? ` bullets--${tone}` : ''}`}>
      {items.map((text, i) => (
        <li key={i}>
          <Txt>{text}</Txt>
        </li>
      ))}
    </ul>
  )
}
