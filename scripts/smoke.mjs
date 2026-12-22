/**
 * Parcours de bout en bout sur un build servi par `vite preview` : les gestes de tous les jours
 * (choisir un matchup, noter, fixer un objectif, réviser, enregistrer et débriefer un résultat,
 * lancer un chrono, exporter, importer, garde-fou, matchup piège, combo, « Je viens de mourir »,
 * adapter le build à l'équipe adverse).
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
  // Chaque sort cité montre sa touche : le Charme d'Ahri est son E.
  await page.locator('.essentials .sp--enemy', { hasText: 'Charme' }).first().waitFor({ timeout: 2000 })
  expect((await page.locator('.essentials .sp--enemy', { hasText: 'Charme' }).first().locator('.sp__key').innerText()) === 'E', 'la touche du Charme n’est pas affichée')
})

await step('build selon la game : deux tanks en face changent runes et objets, puis retour à la fiche', async () => {
  await page.getByRole('link', { name: 'Adapter le build à leur équipe' }).click()
  await page.locator('.plan').waitFor({ timeout: 4000 })
  const plan = () => page.locator('.plan').innerText()
  expect(!(await plan()).includes('Lame du roi déchu'), 'le build contre les tanks est déjà là sans tank')
  for (const [query, name] of [['ornn', 'Ornn'], ['sejuani', 'Sejuani']]) {
    await page.getByRole('searchbox').fill(query)
    await page.locator('.suggest__item', { hasText: name }).first().click()
  }
  expect((await page.getByRole('button', { name: 'Tanks', exact: true }).getAttribute('aria-pressed')) === 'true', '« Tanks » ne s’est pas coché')
  expect((await plan()).includes('Lame du roi déchu') && (await plan()).includes('Conquérant'), 'le build n’a pas changé contre les tanks')
  expect(page.url().includes('vs=Ahri'), `les picks ne sont pas dans l’adresse : ${page.url()}`)
  // Décocher à la main ramène le build de la lane.
  await page.getByRole('button', { name: 'Tanks', exact: true }).click()
  expect(!(await plan()).includes('Lame du roi déchu'), 'décocher « Tanks » ne change rien')
  // Les changements d'équipe n'empilent pas d'historique : un seul retour suffit.
  await page.getByRole('button', { name: 'Retour' }).click()
  await page.waitForSelector('.keys')
  expect(page.url().endsWith('#/m/Katarina/Ahri'), `retour inattendu : ${page.url()}`)
})

await step('carnet : une note sur Ahri, gardée sur la fiche', async () => {
  await page.getByRole('button', { name: /Écrire une note sur Ahri/ }).click()
  await page.getByRole('textbox', { name: 'Nouvelle note' }).fill('Garder E pour la dague du Q après son Charme')
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.locator('.noteitem', { hasText: 'Garder E pour la dague' }).waitFor({ timeout: 2000 })
  const notes = Object.values((await state()).notes ?? {}).filter((n) => !n.deleted)
  expect(notes.length === 1 && notes[0].key === 'Katarina/mid/Ahri', 'la note n’est pas enregistrée sur le matchup')
})

await step('objectif de la game : choisi avant la partie', async () => {
  await page.getByRole('button', { name: "Choisir l'objectif de la game" }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Objectif de la game' })
  await dialog.getByRole('button', { name: /70 sbires à 10 minutes/ }).click()
  await page.getByRole('button', { name: /Objectif de la game : 70 sbires/ }).first().waitFor({ timeout: 2000 })
  expect((await state()).goal?.id === 'cs', 'l’objectif n’est pas enregistré')
})

await step('révision express : 3 cartes du matchup depuis la fiche', async () => {
  await page.getByRole('button', { name: /Réviser \(3 cartes\)/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Révision express' })
  await dialog.locator('.flash').waitFor({ timeout: 4000 })
  for (let i = 0; i < 3; i++) {
    await dialog.locator('.flash__reveal').click()
    await dialog.getByRole('button', { name: 'Je savais' }).click()
  }
  await dialog.getByRole('button', { name: 'Terminé' }).click()
  const cards = Object.keys((await state()).cards ?? {})
  expect(cards.length === 3, `3 cartes attendues dans la progression, ${cards.length} trouvée(s)`)
})

await step('enregistrer une victoire, l’annuler depuis le débrief, puis une défaite débriefée', async () => {
  await page.getByRole('button', { name: 'Victoire', exact: true }).click()
  expect((await liveGames()).length === 1, 'la victoire n’est pas enregistrée')
  const debrief = page.getByRole('dialog', { name: 'Débrief express' })
  await debrief.getByRole('button', { name: 'Annuler la partie' }).click()
  expect((await liveGames()).length === 0, 'l’annulation n’a pas retiré la partie')
  const all = Object.values((await state()).games)
  expect(all.length === 1 && all[0].deleted === true, 'la suppression doit laisser une pierre tombale')
  await page.getByRole('button', { name: 'Défaite', exact: true }).click()
  await debrief.getByRole('button', { name: 'Non', exact: true }).click()
  await debrief.getByRole('button', { name: 'Engager avant son contrôle' }).click()
  await debrief.getByRole('button', { name: 'Mort sur un gank sans ward' }).click()
  await debrief.getByPlaceholder('Une ligne pour toi (facultatif)').fill('Charme pris au niveau 3')
  await debrief.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  const games = await liveGames()
  const g = games[0]
  expect(games.length === 1 && g.win === false && g.enemies.mid === 'Ahri', 'défaite mal enregistrée')
  expect(g.tags?.length === 2 && g.tags.includes('avant-controle') && g.tags.includes('gank-sans-ward'), `erreurs du débrief : ${JSON.stringify(g.tags)}`)
  expect(g.note === 'Charme pris au niveau 3' && g.goal === 'cs' && g.goalKept === false, 'note ou objectif du débrief manquant')
  expect(/^\d+\.\d+$/.test(g.patch ?? ''), 'la partie doit garder le patch du contenu')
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
  // On centre la tuile avant de la toucher : au ras de la barre du bas, elle bouge encore quand le clic part.
  for (const name of ['Caitlyn', 'Leona']) {
    const tile = page.locator('.tile', { hasText: name }).first()
    await tile.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await tile.click()
    await page.locator('.slot', { hasText: name }).waitFor({ timeout: 2000 })
  }
  await page.getByRole('link', { name: /Voir la lane/ }).or(page.getByRole('button', { name: /Voir la lane/ })).click()
  await page.waitForSelector('.essentials')
  expect(page.url().includes('#/bot/Twitch?adc=Caitlyn&sup=Leona'), `URL inattendue : ${page.url()}`)
  expect((await page.locator('.essentials').count()) >= 2, 'les deux fiches ne sont pas affichées')
  await page.getByRole('button', { name: 'Victoire', exact: true }).click()
  // Le débrief s'ouvre après chaque partie : « Passer » le referme, la partie reste.
  await page.getByRole('dialog', { name: 'Débrief express' }).getByRole('button', { name: 'Passer' }).click()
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
  // La courbe arrive dans son propre fichier : elle doit se charger depuis le build.
  await page.getByRole('heading', { name: 'Ta progression' }).waitFor({ timeout: 3000 })
})

await step('guide : un combo se rejoue en plein écran', async () => {
  await page.goto(`${URL_BASE}#/champions/Katarina`)
  await page.locator('.combocard__play').first().click()
  const player = page.getByRole('dialog', { name: /Trade court|Combo/ })
  await player.getByText('Combo de Katarina').waitFor({ timeout: 3000 })
  await player.getByRole('button', { name: 'Étape suivante' }).click()
  await player.locator('.comboplay__count', { hasText: '2 /' }).waitFor({ timeout: 2000 })
  await player.getByRole('button', { name: 'Fermer' }).click()
  expect((await page.locator('dialog.comboplay').count()) === 0, 'le lecteur de combo ne se ferme pas')
})

await step('garde-fou et matchup piège : deux défaites de suite, puis 0V 3D contre Ahri', async () => {
  // Historique posé à la main : Katarina perd trois fois contre Ahri (dont deux dans l'heure), Zed la bat deux fois.
  await page.evaluate(() => {
    const now = Date.now()
    const s = JSON.parse(localStorage.getItem('lanelab:state') ?? '{}')
    const game = (id, ago, me, win) => ({ id, ts: now - ago, me, enemies: { mid: 'Ahri' }, win, updatedAt: now - ago })
    const MIN = 60_000
    const DAY = 24 * 60 * MIN
    s.games = Object.fromEntries(
      [game('t1', 20 * MIN, 'Katarina', false), game('t2', 70 * MIN, 'Katarina', false), game('t3', 3 * DAY, 'Katarina', false), game('t4', 5 * DAY, 'Zed', true), game('t5', 6 * DAY, 'Zed', true)].map((g) => [g.id, g]),
    )
    localStorage.setItem('lanelab:state', JSON.stringify(s))
  })
  await page.goto(URL_BASE)
  await page.reload()
  const guard = page.getByRole('complementary', { name: 'Garde-fou anti-tilt' })
  await guard.getByText('Deux défaites de suite').waitFor({ timeout: 3000 })
  await guard.getByRole('button', { name: 'Fermer ce message' }).click()
  await guard.waitFor({ state: 'detached', timeout: 2000 })
  const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('lanelab:prefs') ?? '{}'))
  expect(prefs.guardDismissed === 'pause:t1', 'le message écarté doit être retenu')
  await page.goto(`${URL_BASE}#/m/Katarina/Ahri`)
  const trap = page.locator('.trap')
  await trap.waitFor({ timeout: 3000 })
  const text = await trap.innerText()
  expect(/0V\s*3D/.test(text) && text.includes('Zed'), `alerte inattendue : ${text.replace(/\n/g, ' ')}`)
})

await step('mode en game : « Je viens de mourir » propose trente secondes de calme', async () => {
  await page.goto(`${URL_BASE}#/game/m/Katarina/Ahri`)
  await page.getByRole('button', { name: 'Je viens de mourir' }).click()
  const reset = page.getByRole('dialog', { name: 'Trente secondes pour toi' })
  await reset.getByRole('button', { name: 'Je repars' }).click()
  await reset.waitFor({ state: 'hidden', timeout: 2000 })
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
