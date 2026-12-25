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

  await control.getByRole('button', { name: 'Afficher le panneau' }).click()
  await panel.getByRole('heading', { name: 'Ahri' }).waitFor()
  const w = await win()
  assert.ok(w.visible && w.onTop && !w.focusable)
  assert.deepEqual(await keys(), [true, true, true])
  await shot(control, 'reglages.png')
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
  await shot(panel, 'mid-essentiel.png')
  await cmd({ type: 'next' })
  await panel.getByText('Adapté à leur équipe').waitFor()
  await panel.getByText('Tanks · ').first().waitFor()
  await shot(panel, 'mid-build.png')
  await cmd({ type: 'next' })
  await panel.getByText('Début de lane').waitFor()
  await cmd({ type: 'next' })
  await panel.getByText('Trade court').waitFor()
  await shot(panel, 'mid-sorts.png')
  await cmd({ type: 'next' })
  await panel.getByText('Magique').waitFor()
  await shot(panel, 'mid-equipe.png')
  await cmd({ type: 'next' })
  await panel.getByText('Danger').waitFor()
  await cmd({ type: 'previous' })
  await panel.getByText('Magique').waitFor()
  await cmd({ type: 'toggle' })
  await panel.locator('.ov__mini').waitFor()
  await shot(panel, 'mini.png')
  await cmd({ type: 'toggle' })
  await control.waitForTimeout(200)
  assert.equal((await win()).visible, false)
  await cmd({ type: 'toggle' })
  await panel.getByText('Magique').waitFor()
  assert.equal((await win()).visible, true)
  const lists = asked.filter((u) => u.endsWith('playerlist')).length
  await control.waitForTimeout(7000)
  assert.equal(asked.filter((u) => u.endsWith('playerlist')).length, lists)
  step('partie mid : matchup reconnu, pages, barre mini, cacher, liste des joueurs lue une seule fois')

  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  assert.equal((await win()).visible, false)
  step('fin de partie : panneau caché')

  game = [player('Jinx', 'ORDER', 'BOTTOM', 'Moi'), player('Caitlyn', 'CHAOS', 'BOTTOM'), player('Thresh', 'CHAOS', 'UTILITY')]
  await panel.getByRole('heading', { name: 'Caitlyn' }).waitFor({ timeout: 10_000 })
  await shot(panel, 'bot-adc.png')
  await cmd({ type: 'next' })
  await panel.getByRole('heading', { name: 'Thresh' }).waitFor()
  await shot(panel, 'bot-support.png')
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

  await cmd({ type: 'settings', patch: { side: 'right', scale: 120 } })
  await control.waitForTimeout(300)
  const { bounds } = await win()
  assert.equal(bounds.width, 528)
  assert.ok(bounds.x > 0)
  assert.equal(JSON.parse(readFileSync(`${tmp}/profil/reglages.json`, 'utf8')).side, 'right')
  step('réglages appliqués et enregistrés')

  // Aucune page ne doit dépasser d'un écran 1080p : les fiches les plus longues, puis chaque page de chaque champion.
  game = null
  await control.getByText('En attente d’une partie').waitFor({ timeout: 15_000 })
  await cmd({ type: 'settings', patch: { side: 'left', scale: 100, sections: ['keys', 'build', 'early', 'mid', 'spells', 'team'] } })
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
    for (let i = 0; i < 6; i++) {
      await control.waitForTimeout(60)
      const height = await panel.evaluate(() => document.querySelector('.ov__card').getBoundingClientRect().height)
      tallest = Math.max(tallest, height)
      await cmd({ type: 'next' })
    }
  }
  assert.ok(tallest < 1056, `panneau trop haut : ${tallest}px`)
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
