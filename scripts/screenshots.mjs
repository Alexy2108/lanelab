/**
 * Captures d'écran de toutes les pages, pour relire le rendu à l'œil.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   node scripts/screenshots.mjs [--out=dossier] [--url=http://localhost:4173/lanelab/] [--only=home,sheet]
 *
 * Playwright n'est pas une dépendance du projet : le script le prend dans l'installation globale
 * (ou dans PLAYWRIGHT_PATH). Il vérifie aussi qu'aucune erreur n'apparaît dans la console.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const playwrightPath = process.env.PLAYWRIGHT_PATH ?? '/opt/node22/lib/node_modules/playwright'
const { chromium } = require(playwrightPath)

const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback
const OUT = path.resolve(arg('out', '../lanelab-shots'))
const URL = arg('url', 'http://localhost:4173/lanelab/')
const ONLY = arg('only', '')?.split(',').filter(Boolean)
const THEMES = arg('themes', 'sombre,clair').split(',')
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome'

const DAY = 86_400_000
const now = Date.now()

/** Quelques parties, favoris et cartes pour que Suivi, Quiz et l'accueil aient de la matière. */
function seedState() {
  const games = {}
  const add = (i, me, enemies, win, daysAgo) => {
    const ts = now - daysAgo * DAY - i * 60_000
    games[`g${i}`] = { id: `g${i}`, ts, me, enemies, win, updatedAt: ts }
  }
  const mids = [
    ['Katarina', 'Ahri', true, 0],
    ['Katarina', 'Ahri', true, 1],
    ['Katarina', 'Ahri', false, 2],
    ['Katarina', 'Yasuo', false, 2],
    ['Katarina', 'Yasuo', false, 3],
    ['Katarina', 'Yasuo', true, 4],
    ['Katarina', 'Yasuo', false, 6],
    ['Katarina', 'Galio', false, 7],
    ['Katarina', 'Galio', false, 8],
    ['Katarina', 'Galio', false, 9],
    ['Katarina', 'Viktor', true, 10],
    ['Katarina', 'Viktor', true, 12],
    ['Katarina', 'Viktor', true, 13],
    ['Akali', 'Syndra', true, 3],
    ['Akali', 'Syndra', false, 5],
    ['Zed', 'Lux', true, 6],
    ['Zed', 'Lux', true, 15],
  ]
  mids.forEach(([me, mid, win, d], i) => add(i, me, { mid }, win, d))
  const bots = [
    ['Twitch', 'Caitlyn', 'Leona', false, 0],
    ['Twitch', 'Caitlyn', 'Leona', true, 1],
    ['Twitch', 'Caitlyn', 'Lux', false, 4],
    ['Twitch', 'Jhin', 'Nautilus', true, 5],
    ['Twitch', 'Jhin', 'Leona', false, 8],
    ['Jinx', 'Draven', 'Thresh', false, 9],
    ['Jinx', 'Ezreal', 'Karma', true, 11],
    ['Samira', 'Ashe', 'Braum', false, 14],
  ]
  bots.forEach(([me, adc, support, win, d], i) => add(100 + i, me, { adc, support }, win, d))
  const flag = (daysAgo) => ({ on: true, updatedAt: now - daysAgo * DAY })
  return {
    version: 1,
    games,
    favorites: { 'Katarina/mid/Ahri': flag(3), 'Katarina/mid/Yasuo': flag(2), 'Twitch/adc/Caitlyn': flag(1) },
    recents: {
      'Katarina/mid/Ahri': { ts: now - 3_600_000, updatedAt: now - 3_600_000 },
      'Katarina/mid/Yasuo': { ts: now - 2 * DAY, updatedAt: now - 2 * DAY },
    },
    cards: {},
    reviews: {},
  }
}

/** `--narrow` : un seul écran de 320 px de large, pour vérifier que rien ne déborde (`--large` : en grand texte). */
const NARROW = process.argv.includes('--narrow')
const VIEWPORTS = NARROW
  ? [{ id: 'narrow', width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]
  : [
      { id: 'mobile', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
      { id: 'desktop', width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    ]

/** Chaque page : nom de fichier, route, et éventuellement une action avant la capture. */
const PAGES = [
  { id: 'home', hash: '#/', prefs: { me: 'Katarina' } },
  { id: 'home-search', hash: '#/', prefs: { me: 'Katarina' }, run: async (page) => page.fill('input[type="search"]', 'yas') },
  { id: 'home-bot', hash: '#/', prefs: { me: 'Twitch' } },
  { id: 'sheet', hash: '#/m/Katarina/Ahri', full: true },
  { id: 'sheet-top', hash: '#/m/Katarina/Ahri' },
  { id: 'sheet-missing', hash: '#/m/Katarina/Yasuo' },
  { id: 'sheet-runes', hash: '#/m/Katarina/Ahri', run: async (page) => page.locator('.setup__runes').first().click({ timeout: 3000 }).catch(() => {}) },
  { id: 'sheet-track', hash: '#/m/Katarina/Ahri', run: openTracked },
  { id: 'bot', hash: '#/bot/Twitch?adc=Caitlyn&sup=Leona', full: true },
  { id: 'bot-top', hash: '#/bot/Twitch?adc=Caitlyn&sup=Leona' },
  { id: 'game-top', hash: '#/game/m/Katarina/Ahri' },
  { id: 'game', hash: '#/game/m/Katarina/Ahri', run: startTimers },
  { id: 'game-bot', hash: '#/game/bot/Twitch?adc=Caitlyn&sup=Leona', run: startTimers },
  { id: 'game-menu', hash: '#/game/m/Katarina/Ahri', run: timerMenu },
  { id: 'game-edit', hash: '#/game/m/Katarina/Ahri', run: async (page) => page.getByRole('button', { name: /Sorts et hâte/ }).nth(2).click({ timeout: 3000 }).catch(() => {}) },
  { id: 'game-clock', hash: '#/game/m/Katarina/Ahri', run: setClock },
  { id: 'game-empty', hash: '#/game' },
  { id: 'champions', hash: '#/champions' },
  { id: 'champion', hash: '#/champions/Katarina', full: true },
  { id: 'champion-empty', hash: '#/champions/Zed' },
  { id: 'learn', hash: '#/learn' },
  { id: 'lesson', hash: '#/learn/lesson/gestion-de-vague', full: true },
  { id: 'draft', hash: '#/learn/draft', full: true, run: fillDraft },
  { id: 'postgame', hash: '#/learn/postgame' },
  { id: 'postgame-question', hash: '#/learn/postgame', run: async (page) => page.getByRole('button', { name: /Commencer/ }).click({ timeout: 3000 }).catch(() => {}) },
  { id: 'quiz', hash: '#/quiz' },
  { id: 'quiz-session', hash: '#/quiz/session?deck=all', run: async (page) => page.locator('.flash__reveal').click({ timeout: 3000 }).catch(() => {}) },
  { id: 'stats', hash: '#/stats', full: true },
  { id: 'settings', hash: '#/settings', full: true },
  { id: 'notfound', hash: '#/nimporte/quoi' },
]

async function startTimers(page) {
  const slots = page.locator('.tslot')
  const n = await slots.count()
  if (n > 0) await slots.nth(0).click()
  if (n > 3) await slots.nth(3).click()
  await page.waitForTimeout(400)
}

async function openTracked(page) {
  // Sur mobile la section est repliée ; sur grand écran elle est déjà ouverte.
  await page.getByRole('button', { name: /Sorts à surveiller/ }).click({ timeout: 1500 }).catch(() => {})
  await page.locator('button.spell__name').first().click({ timeout: 1500 }).catch(() => {})
  await page.locator('.spell').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
}

async function timerMenu(page) {
  const slot = page.locator('.tslot').first()
  await slot.click()
  await page.waitForTimeout(300)
  await slot.click()
  await page.waitForTimeout(200)
}

async function setClock(page) {
  await page.locator('.tslot').nth(4).click()
  await page.locator('.game__clock').click()
  await page.locator('dialog input').first().fill('12:30', { timeout: 2000 }).catch(() => {})
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
}

async function fillDraft(page) {
  for (const name of ['Ahri', 'Zed', 'Yasuo']) {
    await page.getByRole('button', { name, exact: true }).first().click({ timeout: 2000 }).catch(() => {})
  }
  await page.evaluate(() => window.scrollTo(0, 0))
}

const errors = []
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: CHROME, headless: true })

for (const viewport of VIEWPORTS) {
  for (const theme of THEMES) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch,
      locale: 'fr-FR',
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`[${viewport.id}/${theme}] ${page.url()} · ${m.text()}`)
    })
    page.on('pageerror', (e) => errors.push(`[${viewport.id}/${theme}] ${page.url()} · ${e.message}`))
    page.on('requestfailed', (r) => errors.push(`[${viewport.id}/${theme}] requête échouée ${r.url()}`))

    for (const shot of PAGES) {
      if (ONLY.length && !ONLY.includes(shot.id)) continue
      const prefs = { theme, textSize: process.argv.includes('--large') ? 'large' : 'normal', me: null, sort: 'popular', difficulties: [], ...shot.prefs }
      await page.goto(URL)
      await page.evaluate(
        ([state, prefs]) => {
          localStorage.setItem('lanelab:state', JSON.stringify(state))
          localStorage.setItem('lanelab:prefs', JSON.stringify(prefs))
          localStorage.removeItem('lanelab:timers')
        },
        [seedState(), prefs],
      )
      // Page blanche entre les deux : l'app déjà ouverte réécrirait son état en mémoire par-dessus celui qu'on vient de semer.
      await page.goto('about:blank')
      await page.goto(`${URL}${shot.hash}`)
      await page.waitForSelector('#root > *')
      await page.waitForTimeout(350)
      if (shot.run) await shot.run(page)
      await page.waitForTimeout(150)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (overflow > 1) errors.push(`[${viewport.id}/${theme}] ${shot.id} · la page déborde de ${overflow}px en largeur`)
      const base = path.join(OUT, `${viewport.id}-${theme}-${shot.id}`)
      if (!shot.full) {
        await page.screenshot({ path: `${base}.png` })
        continue
      }
      // Page longue : une capture par écran, en défilant, pour pouvoir tout relire à taille réelle.
      const total = await page.evaluate(() => document.documentElement.scrollHeight)
      const step = viewport.height - 140
      const count = Math.min(8, Math.max(1, Math.ceil((total - 140) / step)))
      for (let i = 0; i < count; i++) {
        await page.evaluate((y) => window.scrollTo(0, y), i * step)
        await page.waitForTimeout(120)
        await page.screenshot({ path: `${base}-${i + 1}.png` })
      }
    }
    await context.close()
  }
}

await browser.close()
if (errors.length) {
  console.error(`${errors.length} problème(s) :`)
  for (const e of [...new Set(errors)]) console.error('  ' + e)
  process.exitCode = 1
} else {
  console.log(`Captures écrites dans ${OUT}, aucune erreur console, aucun débordement horizontal.`)
}
