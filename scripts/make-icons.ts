/**
 * Génère les icônes de l'app dans `public/icons/` à partir d'un dessin SVG original :
 * les deux lanes du bord forment un L, la mid lane est le trait d'accent.
 *
 *   node scripts/make-icons.ts
 *
 * Les fichiers produits sont versionnés : inutile de relancer le script en CI.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
const BG = '#0b0c0f'
const INK = '#f2f3f5'
const ACCENT = '#93a5ff'

/** Le symbole seul, dessiné dans un carré de 512. */
const mark = `
  <path d="M170 136v214h214" fill="none" stroke="${INK}" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M266 254l116-116" fill="none" stroke="${ACCENT}" stroke-width="54" stroke-linecap="round"/>`

/** `radius` : arrondi du fond ; `scale` : taille du symbole (zone de sécurité des icônes masquables). */
function svg(radius: number, scale: number): string {
  const offset = (512 * (1 - scale)) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${BG}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${mark}
  </g>
</svg>
`
}

const rounded = svg(116, 1)
const png = (source: string, size: number, file: string) =>
  sharp(Buffer.from(source), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toFile(join(OUT, file))

mkdirSync(OUT, { recursive: true })
writeFileSync(join(OUT, 'favicon.svg'), rounded)
await Promise.all([
  png(rounded, 192, 'icon-192.png'),
  png(rounded, 512, 'icon-512.png'),
  // Masquable : fond plein cadre, symbole dans les 80 % centraux.
  png(svg(0, 0.72), 512, 'maskable-512.png'),
  // iOS arrondit lui-même et n'aime pas la transparence.
  png(svg(0, 0.9), 180, 'apple-touch-icon.png'),
])
console.log(`[icons] 5 fichiers écrits dans ${OUT}`)
