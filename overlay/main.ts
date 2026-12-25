/**
 * Processus principal de l'overlay : interroge le jeu, tient l'état, place le panneau par-dessus.
 *
 * Aucune lecture mémoire, aucune injection, aucun crochet clavier : seulement deux adresses de l'API
 * locale officielle de Riot, une fenêtre transparente et deux raccourcis enregistrés auprès du système.
 */
import { app, BrowserWindow, globalShortcut, ipcMain, screen } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { get } from 'node:https'
import { join } from 'node:path'
import champions from '../data/game/champions.json'
import { MY_CHAMPIONS } from '../src/data/constants.ts'
import { detect, readPlayers } from './detect.ts'
import { cleanSettings } from './types.ts'
import type { Command, OverlayState } from './types.ts'

const POLL_MS = 3000
const PANEL_WIDTH = 440
/** Réponses manquées de suite avant de considérer la partie finie. */
const MISSES_BEFORE_END = 3

const here = import.meta.dirname
const known = { champions: champions.champions, mine: MY_CHAMPIONS }
const settingsFile = () => join(app.getPath('userData'), 'reglages.json')

let state: OverlayState
let control: BrowserWindow | null = null
let panel: BrowserWindow | null = null
let misses = 0

// ───────────────────────────── le jeu ──────────────────────────────────────

/** GET sur l'API locale du jeu. null : pas de partie, ou partie pas encore prête. */
function live(path: 'activeplayername' | 'playerlist'): Promise<unknown> {
  return new Promise((resolve) => {
    const req = get(
      // Le jeu présente un certificat signé par Riot, inconnu de Windows. L'adresse ne sort jamais de cet ordinateur.
      { host: '127.0.0.1', port: 2999, path: `/liveclientdata/${path}`, rejectUnauthorized: false, timeout: 2000 },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk: string) => (body += chunk))
        res.on('error', () => resolve(null))
        res.on('end', () => {
          try {
            resolve(res.statusCode === 200 ? JSON.parse(body) : null)
          } catch {
            resolve(null)
          }
        })
      },
    )
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(null))
  })
}

async function poll(): Promise<void> {
  const name = await live('activeplayername')
  if (typeof name !== 'string' || !name) {
    if (state.phase === 'game' && ++misses >= MISSES_BEFORE_END) update({ phase: 'idle', match: null, page: 0 })
    return
  }
  misses = 0
  // Une vraie partie passe devant la démo.
  if (state.phase !== 'game') update({ phase: 'game', match: null, page: 0, visible: true })
  // Une fois le matchup connu, on ne redemande plus la liste des joueurs.
  if (state.match?.kind !== 'lane') {
    const match = detect(name, readPlayers(await live('playerlist')), known)
    if (match && JSON.stringify(match) !== JSON.stringify(state.match)) update({ match, page: 0 })
  }
  // Certains jeux reprennent le premier plan : on y remet le panneau.
  if (panel?.isVisible()) panel.setAlwaysOnTop(true, 'screen-saver')
}

async function pollForever(): Promise<void> {
  try {
    await poll()
  } catch (e) {
    console.error(e)
  }
  setTimeout(() => void pollForever(), POLL_MS)
}

// ───────────────────────────── état ────────────────────────────────────────

function update(patch: Partial<OverlayState>): void {
  const before = state
  state = { ...state, ...patch }
  const active = state.phase !== 'idle'
  const wasActive = before.phase !== 'idle'
  if (active !== wasActive || before.settings !== state.settings) bindKeys(active)
  if (before.settings !== state.settings) placePanel()
  if (panel && !panel.isDestroyed()) {
    if (active && state.visible) {
      if (!panel.isVisible()) panel.showInactive()
      panel.setAlwaysOnTop(true, 'screen-saver')
    } else panel.hide()
  }
  for (const win of [control, panel]) if (win && !win.isDestroyed()) win.webContents.send('state', state)
}

/** Les raccourcis n'existent que pendant une partie ou la démo : le reste du temps, les touches sont libres. */
function bindKeys(active: boolean): void {
  globalShortcut.unregisterAll()
  const refused: string[] = []
  if (active) {
    const { toggleKey, nextKey } = state.settings
    if (!globalShortcut.register(toggleKey, () => run({ type: 'toggle' }))) refused.push(toggleKey)
    if (!globalShortcut.register(nextKey, () => run({ type: 'next' }))) refused.push(nextKey)
  }
  state = { ...state, refusedKeys: refused }
}

function run(command: Command): void {
  switch (command.type) {
    case 'demo':
      if (state.phase !== 'game') update({ phase: 'demo', match: command.match, page: 0, visible: true })
      break
    case 'stopDemo':
      if (state.phase === 'demo') update({ phase: 'idle', match: null, page: 0 })
      break
    case 'toggle':
      update({ visible: !state.visible })
      break
    case 'next':
      if (state.visible) update({ page: state.page + 1 })
      else update({ visible: true })
      break
    case 'settings': {
      const settings = cleanSettings(command.patch, state.settings)
      update({ settings })
      try {
        writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
      } catch (e) {
        console.error('Réglages non enregistrés', e)
      }
      break
    }
  }
}

// ───────────────────────────── fenêtres ────────────────────────────────────

const webPreferences = { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }

function secure(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
}

/** Une bande sur toute la hauteur de l'écran : le panneau s'y place selon les réglages, le reste est transparent. */
function placePanel(): void {
  if (!panel || panel.isDestroyed()) return
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds
  const w = Math.min(width, Math.round((PANEL_WIDTH * state.settings.scale) / 100))
  panel.setBounds({ x: state.settings.side === 'left' ? x : x + width - w, y, width: w, height })
}

function createWindows(): void {
  control = new BrowserWindow({
    width: 620, height: 800, minWidth: 460, minHeight: 500, title: 'LaneLab Overlay', backgroundColor: '#0b0c0f', autoHideMenuBar: true, webPreferences,
  })
  control.setMenu(null)
  control.on('closed', () => app.quit())
  secure(control)
  void control.loadFile(join(here, 'ui/index.html'))

  panel = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    hasShadow: false, skipTaskbar: true, focusable: false, title: 'LaneLab panneau', webPreferences,
  })
  // Les clics passent au travers, vers le jeu.
  panel.setIgnoreMouseEvents(true)
  panel.setAlwaysOnTop(true, 'screen-saver')
  secure(panel)
  placePanel()
  void panel.loadFile(join(here, 'ui/index.html'), { hash: 'panel' })
}

// ───────────────────────────── démarrage ───────────────────────────────────

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (control?.isMinimized()) control.restore()
    control?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => globalShortcut.unregisterAll())
  void app.whenReady().then(() => {
    let saved: unknown = null
    try {
      saved = JSON.parse(readFileSync(settingsFile(), 'utf8'))
    } catch {
      // Premier lancement, ou fichier abîmé : réglages par défaut.
    }
    state = { phase: 'idle', match: null, page: 0, visible: true, settings: cleanSettings(saved), refusedKeys: [] }
    ipcMain.handle('state', () => state)
    ipcMain.on('command', (_event, command: Command) => run(command))
    createWindows()
    screen.on('display-metrics-changed', placePanel)
    void pollForever()
  })
}
