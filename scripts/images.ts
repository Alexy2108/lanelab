/**
 * Icônes Data Dragon → fichiers de `public/img/` : WebP, à la taille utile pour l'app.
 *
 * Ni réseau ni disque ici : des octets en entrée, des octets en sortie (voir `images.test.ts`).
 * `sync-ddragon.ts` s'en sert juste après chaque téléchargement, et avec `--convert`
 * pour les PNG déjà présents dans le dépôt.
 */
import sharp from 'sharp'
import { IMAGE_EXT } from '../src/data/app-types.ts'
import type { ImageKind } from '../src/data/app-types.ts'

/**
 * Types d'icônes écrits par la synchro. `spells` (sorts et passifs des champions, 865 fichiers)
 * reste hors du précache et hors de l'index : le service worker les met en cache à la demande,
 * et chaque kit dit lesquels existent (voir `scanSpellIcons` dans `build-data.ts`).
 */
export type IconKind = ImageKind | 'spells'

export interface ImageSpec {
  /** Côté maximal en pixels (jamais d'agrandissement). */
  size: number
  /** Qualité WebP, de 1 à 100. */
  quality: number
}

/**
 * Tailles choisies d'après l'affichage réel (styles `.champ` et `.gicon`) :
 * - portraits : 4rem au plus (fiche d'un champion), soit 64 px CSS, 72 en grand texte ;
 *   128 px couvre un écran 2x et c'est déjà la taille des images Riot ;
 * - objets, runes, sorts : 1,375rem (22 px CSS, 25 en grand texte) ; 64 px couvre les écrans 3x
 *   des téléphones, la taille Riot des objets et des sorts, et réduit les runes (jusqu'à 512 px) ;
 * - sorts et passifs des champions : 1,75rem au plus, 64 px suffit aussi.
 * Qualité 80 : différence invisible avec le PNG d'origine à ces tailles, même sur un écran 3x.
 */
export const IMAGE_SPECS: Record<IconKind, ImageSpec> = {
  champions: { size: 128, quality: 80 },
  items: { size: 64, quality: 80 },
  runes: { size: 64, quality: 80 },
  summoners: { size: 64, quality: 80 },
  spells: { size: 64, quality: 80 },
}

/** Nom du fichier d'une icône dans `public/img/<type>/`. */
export const imageFileName = (id: string | number): string => `${id}${IMAGE_EXT}`

/**
 * Convertit une image (PNG, JPEG, WebP…) en WebP réduit pour ce type d'icône.
 * Le rapport largeur/hauteur et la transparence sont conservés.
 * Rejette une image illisible ou tronquée : rien ne doit être écrit dans ce cas.
 */
export async function toWebp(input: Uint8Array, kind: IconKind): Promise<Uint8Array> {
  const { size, quality } = IMAGE_SPECS[kind]
  return sharp(input)
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 6 })
    .toBuffer()
}

/**
 * Fichiers d'un dossier d'icônes à supprimer : tout ce qui n'est pas l'icône d'un id attendu
 * (ancien format comme `.png`, id disparu du jeu, fichier temporaire abandonné).
 */
export function staleImages(files: string[], expectedIds: Iterable<string | number>): string[] {
  const keep = new Set<string>()
  for (const id of expectedIds) keep.add(imageFileName(id))
  return files.filter((f) => !keep.has(f)).sort()
}

/**
 * Version Data Dragon des icônes déjà présentes, par type, dans `public/img/versions.json`
 * (écrit par la synchro, jamais précaché). Une icône de champion change avec un nouveau skin
 * par défaut ou une refonte : sans ce repère, une icône déjà présente ne serait jamais remplacée.
 */
export const ICON_VERSIONS_FILE = 'versions.json'

/**
 * Icônes à télécharger pour un type : toutes si la version Data Dragon a changé depuis la
 * dernière synchro réussie de ce type (ou si `force`), sinon seulement celles qui manquent.
 */
export function iconsToFetch<T extends { id: string | number }>(
  jobs: readonly T[],
  { present, stored, version, force = false }: { present: (id: string | number) => boolean; stored: string | undefined; version: string; force?: boolean },
): { todo: T[]; refresh: boolean } {
  const refresh = force || stored !== version
  return { todo: refresh ? [...jobs] : jobs.filter((j) => !present(j.id)), refresh }
}
