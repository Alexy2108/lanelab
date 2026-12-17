/**
 * Parcours de bout en bout sur un build servi par `vite preview` : les gestes de tous les jours
 * (choisir un matchup, enregistrer un résultat, lancer un chrono, réviser, exporter, importer).
 *
 *   LANELAB_DRAFTS=1 npm run build && npx vite preview --port 4173 &
 *   node scripts/smoke.mjs [--url=http://localhost:4173/lanelab/]
 *
 * Suppose que les fiches d'exemple (Katarina/Ahri, Twitch/Caitlyn, Twitch/Leona) sont dans le build.
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? '/opt/node22/lib/node_modules/playwright')
const URL_BASE = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:4173/lanelab/'

const failures = []
let passed = 0
async function step(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ok  ${name}`)
  } catch (e) {
    failures.push(name)
    console.log(`ÉCHEC ${name}\n      ${String(e.message).split('\n')[0]}`)
  }
}
const expect = (condition, message) => {
  if (!condition) throw new Error(message)
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true, isMobile: true, acceptDownloads: true })
const page = await context.newPage()
const consoleErrors = []
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
page.on('pageerror', (e) => consoleErrors.push(e.message))
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('lanelab:state') ?? '{}'))
const liveGames = async () => Object.values((await state()).games ?? {}).filter((g) => !g.deleted)

await page.goto(URL_BASE)
await page.waitForSelector('#root > *')

await step('accueil : Katarina par défaut, recherche tolérante', async () => {
  await page.getByRole('button', { name: 'Katarina', exact: true }).click()
  await page.getByRole('searchbox').fill('arhi')
  await page.locator('.tile', { hasText: 'Ahri' }).first().waitFor({ timeout: 3000 })
  expect((await page.locator('.tile').count()) >= 1, 'aucun résultat pour « arhi »')
})

await step('ouvrir la fiche Katarina contre Ahri', async () => {
  await page.locator('.tile', { hasText: 'Ahri' }).first().click()
  await page.waitForSelector('.essentials')
  expect(page.url().endsWith('#/m/Katarina/Ahri'), `URL inattendue : ${page.url()}`)
  expect((await page.locator('.keys li').count()) === 3, 'les trois clés ne sont pas affichées')
})

await step('enregistrer une victoire, annuler, puis une défaite', async () => {
  await page.getByRole('button', { name: 'Victoire', exact: true }).click()
  expect((await liveGames()).length === 1, 'la victoire n’est pas enregistrée')
  await page.getByRole('button', { name: 'Annuler' }).click()
  expect((await liveGames()).length === 0, 'l’annulation n’a pas retiré la partie')
  const all = Object.values((await state()).games)
  expect(all.length === 1 && all[0].deleted === true, 'la suppression doit laisser une pierre tombale')
  await page.getByRole('button', { name: 'Défaite', exact: true }).click()
  const games = await liveGames()
  expect(games.length === 1 && games[0].win === false && games[0].enemies.mid === 'Ahri', 'défaite mal enregistrée')
  await page.getByText('Faire le bilan de cette défaite').waitFor({ timeout: 2000 })
})

await step('retour à l’accueil : la fiche ouverte est dans Récents, puis dans Favoris', async () => {
  await page.getByRole('button', { name: 'Retour' }).click()
  await page.waitForSelector('.tile')
  await page.getByRole('searchbox').fill('')
  await page.getByRole('heading', { name: 'Récents' }).waitFor({ timeout: 2000 })
  await page.locator('.tile', { hasText: 'Ahri' }).first().click()
  await page.getByRole('button', { name: /Ajouter Ahri aux favoris/ }).click()
  await page.getByRole('button', { name: 'Retour' }).click()
  await page.getByRole('heading', { name: 'Favoris' }).waitFor({ timeout: 2000 })
  // Un favori n'est pas répété dans Récents.
  expect((await page.getByRole('heading', { name: 'Récents' }).count()) === 0, 'un favori ne doit pas être répété dans Récents')
})

await step('botlane : choisir ADC et support, ouvrir la lane, un toucher compte pour les deux', async () => {
  await page.getByRole('button', { name: 'Twitch', exact: true }).click()
  await page.locator('.tile', { hasText: 'Caitlyn' }).first().click()
  await page.locator('.tile', { hasText: 'Leona' }).first().click()
  await page.getByRole('link', { name: /Voir la lane/ }).or(page.getByRole('button', { name: /Voir la lane/ })).click()
  await page.waitForSelector('.essentials')
  expect(page.url().includes('#/bot/Twitch?adc=Caitlyn&sup=Leona'), `URL inattendue : ${page.url()}`)
  expect((await page.locator('.essentials').count()) >= 2, 'les deux fiches ne sont pas affichées')
  await page.getByRole('button', { name: 'Victoire', exact: true }).click()
  const bot = (await liveGames()).find((g) => g.me === 'Twitch')
  expect(bot && bot.enemies.adc === 'Caitlyn' && bot.enemies.support === 'Leona', 'la partie doit compter contre l’ADC et le support')
})

await step('mode en game : chrono lancé, −10 s, conservé après rechargement, remis à zéro', async () => {
  // Le bouton de la page : une fois la fiche défilée, la barre du haut en montre aussi un raccourci.
  await page.locator('main').getByRole('link', { name: /Mode en game/ }).click()
  await page.waitForSelector('.timers')
  expect((await page.locator('.nav').count()) === 0, 'la barre d’onglets doit disparaître en game')
  const slot = page.locator('.tslot').first()
  await slot.click()
  await page.waitForSelector('.tslot.is-running')
  await slot.click()
  await page.getByRole('button', { name: /10 s/ }).click()
  const text = await slot.innerText()
  expect(/^4:[45]\d/.test(text.trim()), `le chrono devrait être vers 4:50, affiché : ${text.replace(/\n/g, ' ')}`)
  await page.reload()
  await page.waitForSelector('.tslot.is-running')
  await page.locator('.tslot.is-running').first().click()
  await page.getByRole('button', { name: /Remettre à zéro/ }).click()
  expect((await page.locator('.tslot.is-running').count()) === 0, 'le chrono n’a pas été remis à zéro')
})

await step('quiz : une session complète met à jour la progression', async () => {
  await page.goto(`${URL_BASE}#/quiz/session?deck=champion%3AKatarina`)
  await page.waitForSelector('.flash')
  for (let i = 0; i < 12 && (await page.locator('.flash__reveal').count()) > 0; i++) {
    await page.locator('.flash__reveal').click()
    await page.getByRole('button', { name: i % 3 === 0 ? 'À revoir' : 'Je savais' }).click()
  }
  await page.waitForSelector('.quizdone')
  expect(Object.keys((await state()).cards).length > 0, 'aucune carte enregistrée')
})

await step('checklist d’après-game : aller au bout donne un axe de travail', async () => {
  await page.goto(`${URL_BASE}#/learn/postgame`)
  await page.getByRole('button', { name: /Commencer/ }).click()
  for (let i = 0; i < 12 && (await page.locator('.answer').count()) > 0; i++) await page.locator('.answer').nth(1).click()
  await page.locator('.diagnosis').waitFor({ timeout: 3000 })
  await page.getByRole('button', { name: /Enregistrer/ }).click()
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('lanelab:state') ?? '{}').reviews ?? {}).length > 0, null, { timeout: 4000 })
})

let exported = null
await step('réglages : thème appliqué, export puis import sans doublon', async () => {
  await page.goto(`${URL_BASE}#/settings`)
  await page.getByRole('button', { name: /Hextech/ }).or(page.getByRole('radio', { name: /Hextech/ })).click()
  // Le thème change dans une transition de vue (fondu) : il s'applique à l'image suivante, pas dans le clic.
  const applied = await page.waitForFunction(() => document.documentElement.dataset.theme === 'hextech', null, { timeout: 2000 }).then(() => true, () => false)
  expect(applied, 'le thème ne s’applique pas')
  expect((await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content)) === '#06101a', 'theme-color ne suit pas le thème')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter' }).click()])
  exported = JSON.parse(readFileSync(await download.path(), 'utf8'))
  const before = await state()
  await page.locator('input[type="file"]').setInputFiles({ name: 'lanelab.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) })
  await page.waitForTimeout(400)
  const after = await state()
  expect(Object.keys(after.games).length === Object.keys(before.games).length, 'l’import a créé des doublons')
})

await step('import sur un appareil vide : les données reviennent', async () => {
  expect(exported, 'pas de fichier exporté')
  await page.evaluate(() => localStorage.removeItem('lanelab:state'))
  await page.reload()
  await page.waitForSelector('input[type="file"]', { state: 'attached' })
  await page.locator('input[type="file"]').setInputFiles({ name: 'lanelab.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) })
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('lanelab:state') ?? '{}').games ?? {}).length > 0, null, { timeout: 4000 })
  expect((await liveGames()).length === 2, 'les deux parties devraient être revenues')
})

await step('suivi : le bilan reflète les parties', async () => {
  await page.goto(`${URL_BASE}#/stats`)
  await page.waitForSelector('.figures--big')
  const text = await page.locator('.figures--big').innerText()
  expect(text.includes('50') && /1V\s1D/.test(text), `bilan inattendu : ${text.replace(/\n/g, ' ')}`)
})

await step('route inconnue : page « introuvable », sans plantage', async () => {
  await page.goto(`${URL_BASE}#/nimporte/quoi`)
  await page.getByRole('link', { name: /matchups|accueil/i }).first().waitFor({ timeout: 2000 })
})

await browser.close()
if (consoleErrors.length) {
  failures.push('erreurs console')
  for (const e of [...new Set(consoleErrors)]) console.log(`      console : ${e}`)
}
console.log(`\n${passed} étape(s) réussie(s), ${failures.length} échec(s)`)
if (failures.length) process.exitCode = 1
