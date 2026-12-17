import { useState } from 'react'
import type { CSSProperties } from 'react'
import { championName, findItem, findRuneId, hasImages, imageUrl, spellIconUrl, summonerName } from '../app/content.ts'
import type { SlimKit } from '../data/app-types.ts'
import type { SummonerKey } from '../data/schema.ts'
import { hueOf, initials } from '../lib/avatar.ts'
import { KeyCap } from './ui.tsx'

interface ChampionIconProps {
  id: string
  /** Taille en rem (défaut : 3). */
  size?: number
  /** À donner seulement si le nom n'est pas écrit juste à côté. */
  label?: string
  className?: string
  /**
   * Ce portrait peut voyager d'une page à l'autre pendant une navigation (voir `heroTransition`).
   * `main` : c'est le portrait principal de la page, la destination du voyage.
   */
  hero?: boolean | 'main'
}

/** Image déjà en mémoire : affichée tout de suite, sans fondu. Sinon le fondu part à son arrivée. */
function settle(img: HTMLImageElement | null): void {
  if (img && img.complete && img.naturalWidth > 0 && !img.dataset.ready) img.dataset.ready = 'now'
}
function arrive(img: HTMLImageElement): void {
  if (!img.dataset.ready) img.dataset.ready = 'fade'
}

/**
 * Portrait d'un champion : l'image Data Dragon si elle existe dans ce build, recadrée pour couper
 * son liseré sombre, posée en fondu sur une tuile teintée qui réserve la place. Sans image (absente
 * du build ou téléchargement raté) : les initiales sur la même tuile, dont la teinte dérive de l'id.
 */
export function ChampionIcon({ id, size = 3, label, className = '', hero }: ChampionIconProps) {
  const url = imageUrl('champions', id)
  const [failed, setFailed] = useState(false)
  const style = { '--s': `${size}rem`, '--h': hueOf(id) } as CSSProperties
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const }
  const travel = hero ? { 'data-hero': id, ...(hero === 'main' && { 'data-hero-main': '' }) } : null
  if (url && !failed) {
    return (
      <span className={`champ ${className}`} style={style} {...a11y} {...travel}>
        <img ref={settle} src={url} alt="" loading="lazy" decoding="async" draggable={false} onLoad={(e) => arrive(e.currentTarget)} onError={() => setFailed(true)} />
      </span>
    )
  }
  return (
    <span className={`champ champ--avatar ${className}`} style={style} {...a11y} {...travel}>
      {initials(championName(id))}
    </span>
  )
}

type GameKind = 'items' | 'runes' | 'summoners'

/**
 * Petite icône de jeu : le texte reste l'information principale.
 * Sans aucune image de ce type dans le build, rien n'est affiché ; s'il en manque une seule
 * (nom inconnu, téléchargement raté), un emplacement vide garde les lignes alignées.
 */
interface GameIconProps {
  kind: GameKind
  id: string | number | undefined
  className?: string
  /** Sans image : rien du tout, au lieu de l'emplacement vide (là où aucun alignement n'est à garder). */
  optional?: boolean
}

export function GameIcon({ kind, id, className = '', optional = false }: GameIconProps) {
  const url = imageUrl(kind, id)
  const [failed, setFailed] = useState(false)
  if (!hasImages(kind)) return null
  if (!url || failed) return optional ? null : <span className={`gicon gicon--none ${className}`} aria-hidden="true" />
  return <img className={`gicon gicon--${kind} ${className}`} src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />
}

export function ItemLabel({ name }: { name: string }) {
  return (
    <span className="glabel">
      <GameIcon kind="items" id={findItem(name)?.id} />
      {name}
    </span>
  )
}

export function RuneLabel({ name, strong = false }: { name: string; strong?: boolean }) {
  return (
    <span className={`glabel${strong ? ' glabel--strong' : ''}`}>
      <GameIcon kind="runes" id={findRuneId(name)} />
      {name}
    </span>
  )
}

export function SummonerLabel({ id }: { id: SummonerKey }) {
  return (
    <span className="glabel">
      <GameIcon kind="summoners" id={id} />
      {summonerName(id)}
    </span>
  )
}

/**
 * Touche d'un sort avec son icône (passif, Q, W, E, R), la lettre posée dans le coin : l'icône aide
 * à reconnaître le sort en jeu, la lettre reste lisible. Sans icône dans le build, ou si elle ne
 * se charge pas (hors ligne avant toute visite) : la touche seule, comme avant.
 */
export function SpellKey({ kit, spellKey, size }: { kit: SlimKit | undefined; spellKey: string; size?: number }) {
  const url = spellIconUrl(kit, spellKey)
  const [failed, setFailed] = useState(false)
  if (!url || failed) return <KeyCap>{spellKey}</KeyCap>
  return (
    <span className="skey" style={size ? ({ '--s': `${size}rem` } as CSSProperties) : undefined}>
      <img ref={settle} src={url} alt="" loading="lazy" decoding="async" draggable={false} onLoad={(e) => arrive(e.currentTarget)} onError={() => setFailed(true)} />
      <kbd className="skey__key">{spellKey}</kbd>
    </span>
  )
}

/**
 * « Moi contre eux » en portraits : mon champion, puis l'adversaire (ou les deux de la botlane).
 * Décoratif : les noms sont toujours écrits à côté.
 */
export function Versus({ me, enemies, size = 1.75 }: { me: string; enemies: readonly string[]; size?: number }) {
  return (
    <span className="versus" aria-hidden="true">
      <ChampionIcon id={me} size={size} />
      {enemies.length > 0 && <span className="versus__vs">vs</span>}
      {enemies.map((id) => (
        <ChampionIcon key={id} id={id} size={size} />
      ))}
    </span>
  )
}
