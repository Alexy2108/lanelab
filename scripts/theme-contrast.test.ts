import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Vérifie les contrastes WCAG AA des thèmes directement dans le CSS. */
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'styles', 'tokens.css'), 'utf8')

function themeTokens(name: string): Record<string, string> {
  const block = new RegExp(`\\[data-theme='${name}'\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1]
  if (!block) throw new Error(`thème introuvable : ${name}`)
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}

const hex = (value: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(value)
  if (!m) throw new Error(`couleur hexadécimale attendue : ${value}`)
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const luminance = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
/** Couleur `rgb(r g b / a)` posée sur un fond opaque. */
const over = (soft: string, bg: string): string => {
  const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(soft)
  if (!m) throw new Error(`rgb() attendu : ${soft}`)
  const a = Number(m[4])
  const base = hex(bg)
  const mix = [Number(m[1]), Number(m[2]), Number(m[3])].map((c, i) => Math.round(c * a + base[i]! * (1 - a)))
  return `#${mix.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

describe.each(['sombre', 'hextech', 'clair', 'aurore'])('thème %s', (name) => {
  const t = themeTokens(name)
  const surfaces = ['bg', 'surface', 'surface-2'] as const

  it.each(['text', 'text-2', 'text-3'])('%s est lisible (AA 4.5:1) sur toutes les surfaces', (token) => {
    for (const s of surfaces) expect(contrast(t[token]!, t[s]!), `${token} sur ${s}`).toBeGreaterThanOrEqual(4.5)
  })
  it.each(['accent', 'danger', 'go', 'd1', 'd2', 'd3', 'd4', 'd5'])('%s est lisible comme texte sur fond et surface', (token) => {
    for (const s of ['bg', 'surface'] as const) expect(contrast(t[token]!, t[s]!), `${token} sur ${s}`).toBeGreaterThanOrEqual(4.5)
  })
  it('le texte posé sur l’accent est lisible', () => {
    expect(contrast(t['on-accent']!, t.accent!)).toBeGreaterThanOrEqual(4.5)
  })
  it('le texte reste lisible sur les fonds teintés (danger, fenêtre, accent)', () => {
    for (const soft of ['danger-soft', 'go-soft', 'accent-soft']) {
      const bg = over(t[soft]!, t.surface!)
      expect(contrast(t.text!, bg), `text sur ${soft}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t[soft.replace('-soft', '')]!, bg), `couleur sur ${soft}`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('les séparateurs marqués se distinguent du fond', () => {
    expect(contrast(t['line-2']!, t.bg!)).toBeGreaterThanOrEqual(1.6)
  })
})
