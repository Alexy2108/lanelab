/**
 * Processus principal de l'overlay : interroge le jeu, tient l'état, place le panneau par-dessus.
 *
 * Aucune lecture mémoire, aucune injection, aucun crochet clavier : seulement deux adresses de l'API
 * locale officielle de Riot, une fenêtre transparente et trois raccourcis enregistrés auprès du système.
 */
import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { get } from 'node:https'
import { join } from 'node:path'
import champions from '../data/game/champions.json'
import { MY_CHAMPIONS } from '../src/data/constants.ts'
import { detect, readPlayers } from './detect.ts'
import { cleanSettings } from './types.ts'
import type { Command, OverlayState } from './types.ts'

const POLL_MS = 3000
/** Réponses manquées de suite avant de considérer la partie finie. */
const MISSES_BEFORE_END = 3

const here = import.meta.dirname
const known = { champions: champions.champions, mine: MY_CHAMPIONS }
const settingsFile = () => join(app.getPath('userData'), 'reglages.json')

let state: OverlayState
let control: BrowserWindow | null = null
let panel: BrowserWindow | null = null
let misses = 0
let closing: NodeJS.Timeout | undefined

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
    if (state.phase === 'game' && ++misses >= MISSES_BEFORE_END) {
      clearTimeout(closing)
      update({ phase: 'idle', match: null, page: 0 })
    }
    return
  }
  misses = 0
  // Une vraie partie passe devant la démo.
  if (state.phase !== 'game') update({ phase: 'game', match: null, page: 0, view: 'blocks' })
  // Une fois le matchup connu, on ne redemande plus la liste des joueurs.
  if (state.match?.kind !== 'lane') {
    const match = detect(name, readPlayers(await live('playerlist')), known)
    if (match && JSON.stringify(match) !== JSON.stringify(state.match)) {
      const first = !state.match
      update({ match, page: 0 })
      if (first) openSheet()
    }
  }
  // Certains jeux reprennent le premier plan : on y remet le panneau.
  if (panel?.isVisible()) panel.setAlwaysOnTop(true, 'screen-saver')
}

/** La fiche s'ouvre quand le matchup est reconnu, puis laisse la place aux blocs. */
function openSheet(): void {
  update({ view: 'sheet' })
  const { autoClose } = state.settings
  if (autoClose > 0) closing = setTimeout(() => state.view === 'sheet' && update({ view: 'blocks' }), autoClose * 1000)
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
    if (active && state.view !== 'hidden') {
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
    const { sheetKey, nextKey, hideKey } = state.settings
    for (const [key, type] of [[sheetKey, 'sheet'], [nextKey, 'next'], [hideKey, 'hide']] as const) {
      if (!globalShortcut.register(key, () => run({ type }))) refused.push(key)
    }
  }
  state = { ...state, refusedKeys: refused }
}

function run(command: Command): void {
  // Dès qu'une touche sert, la fiche ne se replie plus toute seule.
  if (command.type !== 'settings' && command.type !== 'copy') clearTimeout(closing)
  switch (command.type) {
    case 'demo':
      if (state.phase !== 'game') update({ phase: 'demo', match: command.match, page: 0, view: 'sheet' })
      break
    case 'stopDemo':
      if (state.phase === 'demo') update({ phase: 'idle', match: null, page: 0 })
      break
    case 'sheet':
      update({ view: state.view === 'sheet' ? 'blocks' : 'sheet' })
      break
    case 'next':
      // Fiche fermée : la touche l'ouvre d'abord à l'onglet où elle était.
      if (state.view === 'sheet') update({ page: state.page + 1 })
      else update({ view: 'sheet' })
      break
    case 'hide':
      update({ view: state.view === 'hidden' ? 'blocks' : 'hidden' })
      break
    case 'copy':
      clipboard.writeText(command.text)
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

/** Une vitre transparente sur tout l'écran : la page y pose les blocs aux endroits choisis. */
function placePanel(): void {
  if (!panel || panel.isDestroyed()) return
  const chosen = screen.getAllDisplays().find((d) => d.id === state.settings.display)
  panel.setBounds((chosen ?? screen.getPrimaryDisplay()).bounds)
}

const listDisplays = (): OverlayState['displays'] =>
  screen.getAllDisplays().map((d, i) => ({ id: d.id, label: `Écran ${i + 1} (${d.size.width} × ${d.size.height})${d.id === screen.getPrimaryDisplay().id ? ', principal' : ''}` }))

function displaysChanged(): void {
  update({ displays: listDisplays() })
  placePanel()
}

function createWindows(): void {
  control = new BrowserWindow({
    width: 1120, height: 800, minWidth: 480, minHeight: 500, title: 'LaneLab Overlay', backgroundColor: '#0b0c0f', autoHideMenuBar: true, webPreferences,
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
    state = { phase: 'idle', match: null, page: 0, view: 'blocks', displays: listDisplays(), settings: cleanSettings(saved), refusedKeys: [] }
    ipcMain.handle('state', () => state)
    ipcMain.on('command', (_event, command: Command) => run(command))
    createWindows()
    screen.on('display-metrics-changed', displaysChanged)
    screen.on('display-added', displaysChanged)
    screen.on('display-removed', displaysChanged)
    void pollForever()
  })
}
