import { appendFileSync, mkdirSync } from 'node:fs'
import { release } from 'node:os'
import { join } from 'node:path'
import { app, BrowserWindow, Menu, nativeTheme, type MenuItemConstructorOptions } from 'electron'
import { eventNames } from '@orbit/ipc-contract'
import { internalUrl, SEED_COLOR, type AiEvent, type CommandName } from '@orbit/shared'
import { schemeFor } from '@orbit/ui-theme/tokens'
import { AssistantService } from './ai'
import { AiSecretStore } from './ai-secrets'
import { BrowserToolExecutor } from './ai-tools'
import { ShieldService } from './adblock'
import { registerIpc } from './ipc'
import { OrbitDatabase, type ProfileStore } from './storage'
import { TabManager } from './tabs'
import { setupUpdates } from './updates'

if (process.env.ORBIT_USER_DATA) {
  app.setPath('userData', process.env.ORBIT_USER_DATA)
}

/**
 * Boot failures are fatal but invisible in packaged/GUI launches (Windows has
 * no attached console). Mirror them to a file inside the profile so users and
 * tests can report the real cause instead of a blank window.
 */
function logBootFailure(scope: string, error: unknown): void {
  const detail =
    error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error)
  console.error(`[orbit] ${scope}:`, error)
  try {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'orbit-main.log'), `${new Date().toISOString()} ${scope}: ${detail}\n`)
  } catch {
    // Logging must never take the app down with it.
  }
}

process.on('unhandledRejection', (reason) => logBootFailure('unhandledRejection', reason))
process.on('uncaughtException', (error) => logBootFailure('uncaughtException', error))

app.setName('Orbit')
app.setAppUserModelId('com.orbit.browser')
if (process.env.ORBIT_DISABLE_GPU === '1') app.disableHardwareAcceleration()

/**
 * Orbit's chrome is a translucent fog over whatever sits behind the window.
 * Windows 11 22H2+ draws that blur through DWM acrylic; macOS uses vibrancy.
 * Everywhere else the window falls back to an opaque theme surface so the UI
 * never becomes unreadable or black.
 */
const isMac = process.platform === 'darwin'
const windowsBuild = Number(release().split('.')[2] ?? 0)
const supportsAcrylic = process.platform === 'win32' && windowsBuild >= 22621

let mainWindow: BrowserWindow | null = null
let manager: TabManager | null = null
let db: OrbitDatabase | null = null
let store: ProfileStore | null = null
let shield: ShieldService | null = null
let ai: AssistantService | null = null
let disposeIpc: (() => void) | null = null

function trace(message: string): void {
  if (process.env.ORBIT_E2E !== '1') return
  logBootFailure('trace', message)
}

function resolvedMode(): 'light' | 'dark' | 'eclipse' {
  const preference = manager?.settings.theme ?? 'system'
  if (preference === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  return preference
}

function windowBackground(): string {
  return schemeFor(SEED_COLOR, resolvedMode()).surface
}

function sendState(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !manager) return
  mainWindow.webContents.send(eventNames.state, manager.snapshot())
}

function sendAiEvent(event: AiEvent): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(eventNames.aiEvent, event)
}

function handleCommand(name: CommandName): void {
  if (!manager) return
  const active = manager.activeTab()
  // Chrome commands need the UI renderer to own keyboard focus; when a web
  // view was focused, its native layer would otherwise keep the caret.
  const needsChromeFocus =
    name === 'focus-omnibox' || name === 'jump' || name === 'toggle-assistant'
  if (needsChromeFocus && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.focus()
  }
  switch (name) {
    case 'new-tab':
      manager.createTab({ activate: true })
      mainWindow?.webContents.send(eventNames.command, { name: 'focus-omnibox' })
      return
    case 'new-incognito-tab':
      manager.createTab({ activate: true, incognito: true })
      mainWindow?.webContents.send(eventNames.command, { name: 'focus-omnibox' })
      return
    case 'close-tab':
      if (manager.activeTabId) manager.closeTab(manager.activeTabId)
      break
    case 'reload':
      if (active) manager.reload(active.id)
      break
    case 'hard-reload':
      if (active) manager.reload(active.id, true)
      break
    case 'back':
      if (active) manager.back(active.id)
      break
    case 'forward':
      if (active) manager.forward(active.id)
      break
    case 'next-tab':
      manager.cycleTab(1)
      break
    case 'previous-tab':
      manager.cycleTab(-1)
      break
    case 'zoom-in':
      manager.zoom(0.5)
      break
    case 'zoom-out':
      manager.zoom(-0.5)
      break
    case 'zoom-reset':
      manager.zoom('reset')
      break
    case 'toggle-devtools':
      manager.toggleDevTools()
      break
    case 'jump':
      break
    case 'open-history':
      manager.createTab({ url: internalUrl('history'), activate: true })
      return
    case 'open-bookmarks':
      manager.createTab({ url: internalUrl('bookmarks'), activate: true })
      return
    case 'open-settings':
      manager.createTab({ url: internalUrl('settings'), activate: true })
      return
    case 'open-home':
      manager.createTab({ url: internalUrl('home'), activate: true })
      return
    case 'toggle-assistant':
      break
    default: {
      if (name.startsWith('orbit-')) {
        const index = Number(name.slice('orbit-'.length)) - 1
        const orbit = manager.orbits[index]
        if (orbit) manager.activateOrbit(orbit.id)
      }
    }
  }
  mainWindow?.webContents.send(eventNames.command, { name })
}

function applyMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

async function createShellWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 940,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 14 },
    icon: join(__dirname, '../../resources/icon-256.png'),
    // Keep the window itself transparent so CSS gaps reveal the desktop/backdrop.
    backgroundColor: '#00000000',
    ...(supportsAcrylic ? { backgroundMaterial: 'acrylic' as const } : {}),
    ...(isMac
      ? {
          transparent: true,
          vibrancy: 'under-window' as const,
          visualEffectState: 'active' as const,
        }
      : supportsAcrylic
        ? {}
        : { transparent: true }),
    roundedCorners: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  mainWindow = window

  if (!store) throw new Error('profile store not ready')
  shield = new ShieldService({
    store,
    onStateChange: sendState,
    onPermissionRequest: (request) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(eventNames.permissionRequest, request)
      }
    },
  })
  manager = new TabManager({
    window,
    store,
    onStateChange: sendState,
    onCommand: handleCommand,
    themeBackground: windowBackground,
    shield,
  })
  shield.bindTabResolver((webContentsId) => manager?.tabForWebContentsId(webContentsId))

  const tabs = manager
  const aiSecrets = new AiSecretStore(join(app.getPath('userData'), 'orbit-ai-key'))
  ai = new AssistantService({
    manager: tabs,
    executor: new BrowserToolExecutor({
      manager: tabs,
      store,
      snapshot: () => tabs.snapshot(),
    }),
    secrets: aiSecrets,
    emit: sendAiEvent,
  })

  disposeIpc = registerIpc({
    window,
    manager,
    store,
    shield,
    db: db!,
    ai,
    aiSecrets,
    runCommand: handleCommand,
  })

  window.once('ready-to-show', () => window.show())
  window.on('maximize', sendState)
  window.on('unmaximize', sendState)
  window.on('enter-full-screen', sendState)
  window.on('leave-full-screen', sendState)
  window.on('closed', () => {
    disposeIpc?.()
    disposeIpc = null
    manager?.dispose()
    manager = null
    ai?.reset()
    ai = null
    shield?.dispose()
    shield = null
    mainWindow = null
    db?.flush()
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) manager?.createTab({ url, activate: true })
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) manager?.createTab({ url, activate: true })
  })

  window.webContents.on('did-finish-load', sendState)

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    await window.loadURL(devUrl)
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function boot(): Promise<void> {
  trace('boot:start')
  const file = join(app.getPath('userData'), 'orbit.db')
  const opened = await OrbitDatabase.open(file)
  trace('boot:db-open')
  db = opened.db
  store = opened.store
  applyMenu()
  await createShellWindow()
  setupUpdates()
  trace('boot:window-created')
}

const gotLock = process.env.ORBIT_E2E === '1' || app.requestSingleInstanceLock()
trace(`module-loaded gotLock=${gotLock} electron=${process.versions.electron}`)
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app
    .whenReady()
    .then(async () => {
      trace('app:ready')
      // Hide the Electron token from user-agent strings so sites see a normal
      // Chromium browser. Orbit's own token is appended by the network layer
      // once telemetry-free update checks exist.
      app.userAgentFallback = app.userAgentFallback.replace(/\sElectron\/[\d.]+/i, '')

      nativeTheme.on('updated', () => {
        // Keep the fallback surface in step with the theme. With a native
        // Keep the window transparent so gaps show the desktop/backdrop.
        if (supportsAcrylic) mainWindow?.setBackgroundColor('#00000000')
        sendState()
      })

      await boot()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          createShellWindow().catch((error) => console.error('failed to reopen window', error))
        }
      })
    })
    .catch((error) => {
      logBootFailure('boot', error)
      app.quit()
    })
}

app.on('before-quit', () => {
  manager?.flushSession()
  db?.flush()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
