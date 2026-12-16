import { useState } from 'react'
import type { CSSProperties } from 'react'
import { championName, findItem, findRuneId, hasImages, imageUrl, summonerName } from '../app/content.ts'
import type { SummonerKey } from '../data/schema.ts'
import { hueOf, initials } from '../lib/avatar.ts'

interface ChampionIconProps {
  id: string
  /** Taille en rem (défaut : 3). */
  size?: number
  /** À donner seulement si le nom n'est pas écrit juste à côté. */
  label?: string
  className?: string
}

/**
 * Portrait d'un champion : l'image Data Dragon si elle existe dans ce build,
 * sinon un avatar généré (initiales sur une tuile dont la teinte dérive de l'id).
 */
export function ChampionIcon({ id, size = 3, label, className = '' }: ChampionIconProps) {
  const url = imageUrl('champions', id)
  const [failed, setFailed] = useState(false)
  const style = { '--s': `${size}rem`, '--h': hueOf(id) } as CSSProperties
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const }
  if (url && !failed) {
    return (
      <span className={`champ ${className}`} style={style} {...a11y}>
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      </span>
    )
  }
  return (
    <span className={`champ champ--avatar ${className}`} style={style} {...a11y}>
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
function GameIcon({ kind, id }: { kind: GameKind; id: string | number | undefined }) {
  const url = imageUrl(kind, id)
  const [failed, setFailed] = useState(false)
  if (!hasImages(kind)) return null
  if (!url || failed) return <span className="gicon gicon--none" aria-hidden="true" />
  return <img className="gicon" src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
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
