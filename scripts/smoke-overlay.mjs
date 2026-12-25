/**
 * Parcours complet de l'overlay avec une fausse partie servie sur 127.0.0.1:2999.
 *
 *   npm run overlay:build && xvfb-run -a node scripts/smoke-overlay.mjs [--out=dossier]
 *
 * Playwright vient de l'installation globale (ou de PLAYWRIGHT_PATH), comme les autres vérifications.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:https'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { _electron } = require(process.env.PLAYWRIGHT_PATH ?? '/opt/node22/lib/node_modules/playwright')
const root = path.resolve(import.meta.dirname, '..')
const electronPath = createRequire(path.join(root, 'overlay/package.json'))('electron')
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6)
if (out) mkdirSync(out, { recursive: true })

const tmp = mkdtempSync(path.join(tmpdir(), 'lanelab-overlay-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=test', '-keyout', `${tmp}/k.pem`, '-out', `${tmp}/c.pem`], { stdio: 'ignore' })

const player = (id, team, position, name = id) => ({
  championName: id, rawChampionName: `game_character_displayname_${id}`, position, team, riotId: `${name}#EUW`, riotIdGameName: name,
})
let game = null // null : l'API répond 404, comme pendant le chargement
const asked = []
const server = createServer({ key: readFileSync(`${tmp}/k.pem`), cert: readFileSync(`${tmp}/c.pem`) }, (req, res) => {
  asked.push(req.url)
  const body = !game ? undefined : req.url === '/liveclientdata/activeplayername' ? 'Moi#EUW' : req.url === '/liveclientdata/playerlist' ? game : undefined
  res.writeHead(body === undefined ? 404 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? {}))
})
await new Promise((ok) => server.listen(2999, '127.0.0.1', ok))

const app = await _electron.launch({ executablePath: electronPath, args: ['--no-sandbox', path.join(root, 'overlay/dist'), `--user-data-dir=${tmp}/profil`] })
const errors = []
try {
  while (app.windows().length < 2) await app.waitForEvent('window')
  for (const w of app.windows()) {
    await w.waitForLoadState()
    w.on('pageerror', (e) => errors.push(String(e)))
    w.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  }
  const panel = app.windows().find((w) => w.url().endsWith('#panel'))
  const control = app.windows().find((w) => w !== panel)
  const win = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().endsWith('#panel'))
    return { visible: w.isVisible(), onTop: w.isAlwaysOnTop(), focusable: w.isFocusable(), bounds: w.getBounds() }
  })
  const keys = () => app.evaluate(({ globalShortcut }) => ['F8', 'F9', 'F10'].map((k) => globalShortcut.isRegistered(k)))
  const cmd = (command) => control.evaluate((c) => window.overlay.send(c), command)
  const shot = async (page, name) => out && page.screenshot({ path: path.join(out, name), omitBackground: true })
  const step = (name) => console.log(`✓ ${name}`)

  await control.getByText('En attente d’une partie').waitFor()
  assert.equal((await win()).visible, false)
  assert.deepEqual(await keys(), [false, false, false])
  step('au repos : panneau caché, touches libres')

  await control.getByRole('button', { name: 'Afficher sur l’écran' }).click()
  await panel.getByRole('heading', { name: 'Ahri' }).waitFor()
  const w = await win()
  assert.ok(w.visible && w.onTop && !w.focusable)
  assert.deepEqual(await keys(), [true, true, true])
  await shot(control, 'reglages.png')
  await shot(panel, 'demo.png')
  step('démo : panneau visible, au-dessus, sans prendre le focus')

  await cmd({ type: 'stopDemo' })
  await control.getByText('En attente d’une partie').waitFor()
  assert.equal((await win()).visible, false)
  step('fin de démo')

  game = [
    player('Katarina', 'ORDER', 'MIDDLE', 'Moi'), player('Ahri', 'CHAOS', 'MIDDLE'), player('Ornn', 'CHAOS', 'TOP'),
    player('Sejuani', 'CHAOS', 'JUNGLE'), player('Jinx', 'CHAOS', 'BOTTOM'), player('Soraka', 'CHAOS', 'UTILITY'),
  ]
  await panel.getByText('Ta fenêtre').waitFor({ timeout: 10_000 })
  await panel.getByRole('heading', { name: 'Ahri' }).waitFor()
  await shot(panel, 'mid-duel.png')
  for (const [tab, text] of [['plan', 'Garde un sbire'], ['build', 'Changé pour leur équipe'], ['sorts', 'Trade court'], ['equipe', 'Leurs dégâts']]) {
    await cmd({ type: 'next' })
    await panel.getByText(text).first().waitFor()
    await shot(panel, `mid-${tab}.png`)
  }
  await cmd({ type: 'next' })
  await panel.getByText('Danger').waitFor()
  await cmd({ type: 'sheet' })
  await panel.locator('[data-item=build]').waitFor()
  assert.equal(await panel.locator('.ov__item').count(), 3)
  assert.equal(await panel.locator('[data-item=sheet]').count(), 0)
  await shot(panel, 'blocs.png')
  await cmd({ type: 'hide' })
  await control.waitForTimeout(200)
  assert.equal((await win()).visible, false)
  await cmd({ type: 'hide' })
  await panel.locator('[data-item=watch]').waitFor()
  assert.equal((await win()).visible, true)
  const lists = asked.filter((u) => u.endsWith('playerlist')).length
  await control.waitForTimeout(7000)
  assert.equal(asked.filter((u) => u.endsWith('playerlist')).length, lists)
  step('partie mid : fiche ouverte, onglets, blocs, cacher, liste des joueurs lue une seule fois')

  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  assert.equal((await win()).visible, false)
  step('fin de partie : panneau caché')

  game = [player('Jinx', 'ORDER', 'BOTTOM', 'Moi'), player('Caitlyn', 'CHAOS', 'BOTTOM'), player('Thresh', 'CHAOS', 'UTILITY')]
  await panel.getByRole('heading', { name: 'Caitlyn' }).waitFor({ timeout: 10_000 })
  await shot(panel, 'bot-adc.png')
  await cmd({ type: 'next' })
  await panel.getByRole('heading', { name: 'Thresh' }).waitFor()
  await cmd({ type: 'sheet' })
  await panel.locator('.ov__watch > div').nth(1).waitFor()
  await shot(panel, 'bot-blocs.png')
  step('partie botlane : ADC puis support')

  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  game = [player('Zed', 'ORDER', 'NONE', 'Moi'), player('Ahri', 'CHAOS', 'NONE'), player('Syndra', 'CHAOS', 'NONE')]
  await panel.getByText('Adversaire direct inconnu').waitFor({ timeout: 10_000 })
  await cmd({ type: 'next' })
  await panel.getByRole('heading', { name: 'Syndra' }).waitFor()
  step('sans poste : on fait défiler les adversaires')

  await control.getByRole('button', { name: 'Copier le set Zed' }).click()
  await control.getByText('Copié.').waitFor()
  const set = JSON.parse(await app.evaluate(({ clipboard }) => clipboard.readText()))
  assert.deepEqual(set.associatedChampions, [238])
  step(`set d'objets copié : ${set.blocks.map((b) => b.type).join(', ')}`)

  // Aperçu : on glisse un bloc, il bouge aussi sur le jeu et sa place est enregistrée.
  await cmd({ type: 'sheet' })
  const block = control.locator('.pv [data-item=skills]')
  const from = await block.boundingBox()
  const area = await control.locator('.pv').boundingBox()
  await control.mouse.move(from.x + 5, from.y + 5)
  await control.mouse.down()
  await control.mouse.move(area.x + area.width / 2, area.y + area.height / 2, { steps: 5 })
  await control.mouse.up()
  await panel.locator('[data-item=skills].is-placed').waitFor()
  const box = await panel.locator('[data-item=skills]').boundingBox()
  assert.ok(box.x > 850 && box.x < 1060 && box.y > 480 && box.y < 600, JSON.stringify(box))
  await shot(control, 'reglages-place.png')
  await cmd({ type: 'settings', patch: { side: 'right', scale: 120 } })
  await control.waitForTimeout(300)
  const { bounds } = await win()
  assert.deepEqual([bounds.width, bounds.height], [1920, 1080])
  const right = await panel.locator('[data-item=build]').boundingBox()
  assert.ok(Math.abs(right.x + right.width - 1908) < 2, JSON.stringify(right))
  const saved = JSON.parse(readFileSync(`${tmp}/profil/reglages.json`, 'utf8'))
  assert.equal(saved.side, 'right')
  assert.ok(saved.positions.skills)
  await control.getByRole('button', { name: 'Remettre en place' }).click()
  await panel.locator('.ov__dock [data-item=skills]').waitFor()
  step('réglages : bloc glissé dans l’aperçu, côté, taille, remise en place')

  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  await app.evaluate(() => { const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 30_000 ? 1500 : ms, ...a) })
  await cmd({ type: 'settings', patch: { autoClose: 30 } })
  game = [player('Akali', 'ORDER', 'MIDDLE', 'Moi'), player('Ahri', 'CHAOS', 'MIDDLE')]
  await panel.locator('[data-item=sheet]').waitFor({ timeout: 10_000 })
  await panel.locator('[data-item=watch]').waitFor({ timeout: 5000 })
  step('la fiche se replie toute seule')

  // Même à 140 %, la fiche ne doit pas dépasser d'un écran 1080p : les fiches les plus longues, puis chaque page de chaque champion.
  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  await cmd({ type: 'settings', patch: { side: 'left', scale: 100, sections: ['duel', 'plan', 'early', 'mid', 'build', 'spells', 'team'] } })
  const sheets = readdirSync(path.join(root, 'data/matchups'), { recursive: true }).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(root, 'data/matchups', f), 'utf8')))
  const longest = (size) => sheets.toSorted((a, b) => size(b) - size(a)).slice(0, 4)
  const picked = [
    ...longest((s) => [...s.keys, s.danger, s.window].join('').length),
    ...longest((s) => s.phases.early.join('').length),
    ...longest((s) => s.phases.mid.join('').length),
    ...['Katarina', 'Akali', 'Zed', 'Twitch', 'Samira', 'Jinx'].map((me) => sheets.find((s) => s.me === me)),
  ]
  let tallest = 0
  for (const s of picked) {
    const enemies = [...new Set([s.enemy, 'Ornn', 'Sejuani', 'Soraka', 'Vi'])]
    await cmd({ type: 'demo', match: { kind: 'lane', me: s.me, lane: [{ role: s.role, enemy: s.enemy }], enemies, allies: [] } })
    for (let i = 0; i < 7; i++) {
      await control.waitForTimeout(60)
      const height = await panel.evaluate(() => document.querySelector('.ov__item .ov__box').getBoundingClientRect().height)
      tallest = Math.max(tallest, height)
      await cmd({ type: 'next' })
    }
  }
  assert.ok(tallest * 1.4 < 1056, `fiche trop haute : ${tallest}px`)
  step(`pages les plus longues : ${Math.round(tallest)} px de haut au maximum`)

  const allowed = new Set(['/liveclientdata/activeplayername', '/liveclientdata/playerlist'])
  assert.deepEqual(asked.filter((u) => !allowed.has(u)), [])
  assert.deepEqual(errors, [])
  step('aucune autre donnée du jeu demandée, aucune erreur')
} finally {
  await app.close()
  server.close()
  rmSync(tmp, { recursive: true, force: true })
}
