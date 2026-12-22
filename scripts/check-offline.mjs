/**
 * Vérifie la PWA sur un build servi par `vite preview` :
 * le service worker s'enregistre, puis l'app fonctionne hors ligne après une seule visite
 * (coquille, contenu, images), sans aucune requête vers l'extérieur.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   node scripts/check-offline.mjs [--url=http://localhost:4173/lanelab/]
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? '/opt/node22/lib/node_modules/playwright')
const URL_BASE = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:4173/lanelab/'
const origin = new URL(URL_BASE).origin

const problems = []
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' })
const page = await context.newPage()
const external = new Set()
page.on('request', (r) => {
  const url = r.url()
  if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) external.add(url)
})
// Les icônes de sorts ne sont pas précachées (mises en cache à la première lecture) : hors ligne,
// une icône jamais vue manque et l'app affiche la touche à la place. Ce n'est pas une panne.
const SPELL_ICON = /\/img\/spells\//
let spellMisses = 0
page.on('console', (m) => {
  if (m.type() !== 'error') return
  if (SPELL_ICON.test(m.location()?.url ?? '') || SPELL_ICON.test(m.text())) spellMisses++
  else problems.push(`console : ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`erreur : ${e.message}`))
page.on('requestfailed', (r) => {
  if (SPELL_ICON.test(r.url())) spellMisses++
  else problems.push(`requête échouée : ${r.url()} (${r.failure()?.errorText ?? '?'})`)
})

// 1. Une seule visite, en ligne.
await page.goto(URL_BASE)
await page.waitForSelector('#root > *')
const registered = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return false
  const reg = await navigator.serviceWorker.ready
  return Boolean(reg.active)
})
if (!registered) problems.push('le service worker ne s’est pas activé')
// Laisse le temps au pré-cache de se remplir.
await page.waitForFunction(async () => (await caches.keys()).length > 0, null, { timeout: 15_000 }).catch(() => problems.push('aucun cache créé'))
await page.waitForTimeout(1500)
const cached = await page.evaluate(async () => {
  let n = 0
  for (const name of await caches.keys()) n += (await (await caches.open(name)).keys()).length
  return n
})

// 2. Hors ligne : rechargement puis navigation dans toutes les sections.
await context.setOffline(true)
const visits = [
  ['#/', '.topbar__title'],
  ['#/m/Katarina/Ahri', '.essentials'],
  ['#/bot/Twitch?adc=Caitlyn&sup=Leona', '.essentials'],
  ['#/game/m/Katarina/Ahri', '.timers'],
  ['#/champions/Katarina', '.main'],
  ['#/learn', '.main'],
  ['#/learn/draft', '.main'],
  ['#/learn/postgame', '.main'],
  ['#/quiz', '.main'],
  ['#/stats', '.main'],
  ['#/settings', '.main'],
  ['#/build/Akali?vs=Ornn,Sion,Lulu', '.plan'],
]
for (const [hash, selector] of visits) {
  try {
    await page.goto(`${URL_BASE}${hash}`)
    await page.reload()
    await page.waitForSelector(selector, { timeout: 5000 })
    const broken = await page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 300))
      return [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src)
    })
    if (broken.length) problems.push(`${hash} : ${broken.length} image(s) cassée(s) hors ligne, ex. ${broken[0]}`)
    if (await page.locator('.loaderror').count()) problems.push(`${hash} : erreur de chargement hors ligne`)
  } catch (e) {
    problems.push(`${hash} : ne s'affiche pas hors ligne (${e.message.split('\n')[0]})`)
  }
}
await browser.close()

if (external.size) problems.push(`requêtes externes : ${[...external].join(', ')}`)
console.log(`service worker actif : ${registered ? 'oui' : 'non'} · ${cached} entrées en cache · ${visits.length} pages visitées hors ligne`)
if (spellMisses) console.log(`icônes de sorts jamais vues en ligne, remplacées par la touche : ${spellMisses}`)
if (problems.length) {
  console.error(`${problems.length} problème(s) :`)
  for (const p of [...new Set(problems)]) console.error('  ' + p)
  process.exitCode = 1
} else {
  console.log('Hors ligne : tout fonctionne, aucune requête externe.')
}
