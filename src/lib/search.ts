/** Recherche de champions : insensible à la casse, aux accents et à la ponctuation. */

/** "Kai'Sa" → "kaisa", "Maître Yi" → "maitreyi". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]/g, '')
}

/** Mots d'un nom, normalisés : "Aurelion Sol" → ["aurelion", "sol"]. */
function words(text: string): string[] {
  return text
    .split(/[\s.\-&]+/)
    .map(normalize)
    .filter((w) => w.length > 0)
}

/** Surnoms courants qui ne sont ni un début de nom ni des initiales. */
const ALIASES: Record<string, string[]> = {
  AurelionSol: ['asol'],
  Gangplank: ['gp'],
  JarvanIV: ['j4'],
  Leblanc: ['lb'],
  MonkeyKing: ['wukong', 'singe'],
  Nunu: ['willump'],
  Renata: ['glasc'],
  Warwick: ['ww'],
}

export interface Searchable {
  id: string
  name: string
}

/** Distance d'édition bornée : renvoie vrai si a et b diffèrent d'au plus une faute de frappe. */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (a.length < b.length) j++
    else {
      // substitution, ou deux lettres inversées
      if (a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2
        j += 2
      } else {
        i++
        j++
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/**
 * Pertinence d'un champion pour une recherche : 0 = pas de correspondance.
 * La requête doit déjà être normalisée.
 */
export function matchScore(q: string, champion: Searchable): number {
  if (q.length === 0) return 1
  const name = normalize(champion.name)
  const id = normalize(champion.id)
  if (name === q || id === q) return 100
  if (ALIASES[champion.id]?.includes(q)) return 90
  if (name.startsWith(q)) return 80
  if (id.startsWith(q)) return 70
  const parts = words(champion.name)
  if (parts.slice(1).some((w) => w.startsWith(q))) return 60
  if (parts.length > 1 && q.length > 1 && parts.map((w) => w[0]).join('').startsWith(q)) return 55
  if (name.includes(q) || id.includes(q)) return 40
  if (ALIASES[champion.id]?.some((a) => a.startsWith(q))) return 35
  // Tolérance d'une faute de frappe à partir de 4 lettres, sur le début du nom.
  if (q.length >= 4) {
    for (const len of [q.length - 1, q.length, q.length + 1]) {
      if (len >= 3 && len <= name.length && withinOneEdit(q, name.slice(0, len))) return 20
    }
  }
  return 0
}

/** Filtre et trie une liste par pertinence. L'ordre d'entrée départage les ex æquo. */
export function searchChampions<T extends Searchable>(query: string, list: readonly T[]): T[] {
  const q = normalize(query)
  if (q.length === 0) return [...list]
  return list
    .map((item, index) => ({ item, index, score: matchScore(q, item) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.item)
}
