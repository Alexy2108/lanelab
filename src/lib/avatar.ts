/** Avatar généré quand le portrait d'un champion n'est pas disponible. */

/** Teinte stable dérivée de l'id (0 à 359). */
export function hueOf(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return h
}

/** "Katarina" → "Ka", "Miss Fortune" → "MF", "Kai'Sa" → "Ka", "Nunu et Willump" → "NW". */
export function initials(name: string): string {
  const words = name.split(/[\s.\-&]+/).filter((w) => /[A-Za-zÀ-ÿ]/.test(w) && !/^(et|de|du|la|le)$/i.test(w))
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase()
  const word = (words[0] ?? name).replace(/[^A-Za-zÀ-ÿ]/g, '')
  return word.slice(0, 1).toUpperCase() + word.slice(1, 2).toLowerCase()
}
