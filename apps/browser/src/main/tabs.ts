import { BrowserWindow, WebContentsView, session, type Session, type WebContents } from 'electron'
import type { CommandName } from '@orbit/ipc-contract'
import {
  HOME_URL,
  isInternalUrl,
  normalizeInput,
  originOf,
  parseInternalUrl,
  shortcutFor,
  type BrowserSnapshot,
  type OrbitInfo,
  type Settings,
  type TabInfo,
} from '@orbit/shared'
import type { ShieldService } from './adblock'
import type { ProfileStore } from './storage'

const INTERNAL_TITLES: Record<string, string> = {
  home: 'Home',
  history: 'History',
  bookmarks: 'Bookmarks',
  settings: 'Settings',
  search: 'Orbit Search',
}

export interface CreateTabOptions {
  url?: string
  orbitId?: string
  activate?: boolean
  incognito?: boolean
}

export interface TabManagerDeps {
  window: BrowserWindow
  store: ProfileStore
  onStateChange: () => void
  onCommand: (name: CommandName) => void
  themeBackground: () => string
  shield: ShieldService
}

/**
 * Owns every WebContentsView (one renderer process per tab) and the tab model.
 * Remote content never runs in the chrome renderer: it lives here.
 */
export class TabManager {
  readonly tabs = new Map<string, TabInfo>()
  orbits: OrbitInfo[]
  settings: Settings
  activeTabId: string | null = null
  activeOrbitId: string

  private order: string[] = []
  private readonly views = new Map<string, WebContentsView>()
  private readonly activeByOrbit = new Map<string, string | null>()
  private readonly sessions = new Set<string>()
  private readonly historyGuard = new Map<string, number>()
  private bounds = { x: 0, y: 0, width: 0, height: 0 }
  private layoutVisible = true
  private publishTimer: NodeJS.Timeout | null = null
  private saveTimer: NodeJS.Timeout | null = null

  constructor(private readonly deps: TabManagerDeps) {
    this.orbits = this.deps.store.listOrbits()
    this.settings = this.deps.store.getSettings()
    const restored = this.deps.store.loadSession()

    const validOrbit = new Set(this.orbits.map((orbit) => orbit.id))
    for (const tab of restored.tabs) {
      if (!validOrbit.has(tab.orbitId)) continue
      this.tabs.set(tab.id, tab)
      this.order.push(tab.id)
    }
    for (const [orbitId, activeTabId] of restored.sessions) {
      if (!validOrbit.has(orbitId)) continue
      this.activeByOrbit.set(orbitId, activeTabId)
    }

    this.activeOrbitId = this.orbits[0]?.id ?? 'personal'
    const wantedActive = this.activeByOrbit.get(this.activeOrbitId) ?? null
    if (wantedActive && this.tabs.has(wantedActive)) {
      this.activeTabId = wantedActive
    } else {
      const first = this.tabsForOrbit(this.activeOrbitId)[0]
      this.activeTabId = first?.id ?? null
    }

    if (this.tabsForOrbit(this.activeOrbitId).length === 0) {
      this.createTab({ url: HOME_URL, orbitId: this.activeOrbitId, activate: true })
    } else if (this.activeTabId) {
      this.activateTab(this.activeTabId, { focus: false })
    }
  }

  // --- Queries ------------------------------------------------------------

  tabsForOrbit(orbitId: string): TabInfo[] {
    const list = this.order
      .map((id) => this.tabs.get(id))
      .filter((tab): tab is TabInfo => Boolean(tab) && tab!.orbitId === orbitId)
    return [...list.filter((tab) => tab.pinned), ...list.filter((tab) => !tab.pinned)]
  }

  orderedTabs(): TabInfo[] {
    const byOrbit = new Map<string, TabInfo[]>()
    for (const orbit of this.orbits) byOrbit.set(orbit.id, this.tabsForOrbit(orbit.id))
    return [...byOrbit.values()].flat()
  }

  snapshot(): BrowserSnapshot {
    return {
      tabs: this.orderedTabs(),
      activeTabId: this.activeTabId,
      orbits: this.orbits,
      activeOrbitId: this.activeOrbitId,
      settings: this.settings,
      maximized: this.deps.window.isMaximized(),
      platform: process.platform,
      shieldBlocked: this.deps.shield.blockedTotal(),
    }
  }

  activeTab(): TabInfo | null {
    return this.activeTabId ? (this.tabs.get(this.activeTabId) ?? null) : null
  }

  tabForWebContentsId(webContentsId: number): TabInfo | undefined {
    for (const [tabId, view] of this.views) {
      if (view.webContents.id === webContentsId) return this.tabs.get(tabId)
    }
    return undefined
  }

  getView(tabId: string): WebContentsView | undefined {
    return this.views.get(tabId)
  }

  // --- Tab lifecycle ------------------------------------------------------

  createTab(options: CreateTabOptions = {}): TabInfo | null {
    const orbitId = options.orbitId ?? this.activeOrbitId
    if (!this.orbits.some((orbit) => orbit.id === orbitId)) return null

    const url = options.url ?? HOME_URL
    const internal = isInternalUrl(url)
    const tab: TabInfo = {
      id: crypto.randomUUID(),
      orbitId,
      kind: internal ? 'internal' : 'web',
      url,
      title: internal ? titleForInternal(url) : 'New tab',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      pinned: false,
      incognito: options.incognito || undefined,
    }

    this.tabs.set(tab.id, tab)
    this.order.push(tab.id)

    if (options.activate !== false) {
      this.activeOrbitId = orbitId
      this.activateTab(tab.id)
    } else {
      this.publish()
      this.scheduleSave()
    }
    return tab
  }

  closeTab(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return

    const siblings = this.tabsForOrbit(tab.orbitId)
    const index = siblings.findIndex((candidate) => candidate.id === tabId)

    this.destroyView(tabId)
    this.tabs.delete(tabId)
    this.order = this.order.filter((id) => id !== tabId)
    if (this.activeByOrbit.get(tab.orbitId) === tabId) {
      this.activeByOrbit.set(tab.orbitId, null)
    }
    if (tab.incognito) void this.clearIncognitoSessionIfUnused()

    if (this.activeTabId === tabId) {
      const remaining = this.tabsForOrbit(tab.orbitId)
      const next = remaining[Math.min(index, remaining.length - 1)]
      if (next) {
        this.activeTabId = next.id
        this.activateTab(next.id)
      } else {
        this.activeTabId = null
        if (tab.orbitId === this.activeOrbitId) {
          this.createTab({ url: HOME_URL, orbitId: tab.orbitId, activate: true })
          return
        }
      }
    }
    this.publish()
    this.scheduleSave()
  }

  activateTab(tabId: string, options: { focus?: boolean } = {}): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return
    this.activeTabId = tabId
    this.activeOrbitId = tab.orbitId
    this.activeByOrbit.set(tab.orbitId, tabId)

    if (tab.kind === 'web') {
      const view = this.ensureView(tab)
      view.setVisible(this.layoutVisible)
      view.setBounds(this.bounds)
      if (options.focus !== false) view.webContents.focus()
    } else {
      this.deps.window.webContents.focus()
    }

    for (const [id, view] of this.views) {
      if (id !== tabId) view.setVisible(false)
    }

    this.publish()
    this.scheduleSave()
  }

  activateOrbit(orbitId: string): void {
    if (!this.orbits.some((orbit) => orbit.id === orbitId)) return
    this.activeOrbitId = orbitId
    const remembered = this.activeByOrbit.get(orbitId)
    const target =
      remembered && this.tabs.get(remembered)?.orbitId === orbitId
        ? remembered
        : this.tabsForOrbit(orbitId)[0]?.id
    if (target) {
      this.activateTab(target)
    } else {
      this.createTab({ url: HOME_URL, orbitId, activate: true })
    }
  }

  cycleTab(delta: 1 | -1): void {
    const tabs = this.tabsForOrbit(this.activeOrbitId)
    if (tabs.length < 2 || !this.activeTabId) return
    const index = tabs.findIndex((tab) => tab.id === this.activeTabId)
    const next = tabs[(index + delta + tabs.length) % tabs.length]
    if (next) this.activateTab(next.id)
  }

  moveTabToOrbit(tabId: string, orbitId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab || !this.orbits.some((orbit) => orbit.id === orbitId) || tab.orbitId === orbitId) {
      return
    }
    const wasActive = this.activeTabId === tabId
    const previousOrbit = tab.orbitId
    tab.orbitId = orbitId
    this.destroyView(tabId)
    if (this.activeByOrbit.get(previousOrbit) === tabId) {
      this.activeByOrbit.set(previousOrbit, this.tabsForOrbit(previousOrbit)[0]?.id ?? null)
    }
    if (wasActive) {
      this.activeByOrbit.set(orbitId, tabId)
      this.activeOrbitId = orbitId
      this.activateTab(tabId)
    } else {
      this.publish()
      this.scheduleSave()
    }
  }

  setPinned(tabId: string, pinned: boolean): void {
    const tab = this.tabs.get(tabId)
    if (!tab || tab.pinned === pinned) return
    tab.pinned = pinned
    this.publish()
    this.scheduleSave()
  }

  // --- Navigation ---------------------------------------------------------

  /**
   * Resolve omnibox input and navigate. Returns the resolved URL so the
   * renderer can clear the omnibox immediately.
   */
  navigate(tabId: string, input: string): string | null {
    const tab = this.tabs.get(tabId)
    if (!tab) return null
    const resolved = normalizeInput(input, this.settings.searchTemplate)
    this.applyNavigation(tab, resolved.url)
    return resolved.url
  }

  openFromOmnibox(input: string, newTab = false): void {
    const resolved = normalizeInput(input, this.settings.searchTemplate)
    const active = this.activeTab()
    if (newTab || !this.activeTabId) {
      this.createTab({ url: resolved.url, activate: true, incognito: active?.incognito })
      return
    }
    const tab = active
    if (!tab) return
    this.applyNavigation(tab, resolved.url)
  }

  private applyNavigation(tab: TabInfo, url: string): void {
    const internal = isInternalUrl(url)
    tab.url = url
    tab.error = undefined
    tab.crashed = false
    tab.faviconUrl = internal ? undefined : tab.faviconUrl

    if (internal) {
      tab.kind = 'internal'
      tab.title = titleForInternal(url)
      tab.loading = false
      tab.canGoBack = false
      tab.canGoForward = false
      this.destroyView(tab.id)
      this.deps.window.webContents.focus()
      if (this.activeTabId === tab.id) {
        for (const view of this.views.values()) view.setVisible(false)
      }
      this.publish()
      this.scheduleSave()
      return
    }

    tab.kind = 'web'
    tab.loading = true
    if (!tab.title || tab.title === 'New tab') tab.title = new URL(url).host
    tab.faviconUrl = undefined

    const view = this.ensureView(tab)
    this.activeOrbitId = tab.orbitId
    this.activeTabId = tab.id
    this.activeByOrbit.set(tab.orbitId, tab.id)
    for (const [id, other] of this.views) {
      other.setVisible(id === tab.id && this.layoutVisible)
      other.setBounds(this.bounds)
    }
    view.webContents.focus()

    const current = view.webContents.getURL()
    if (current !== url) {
      view.webContents.loadURL(url).catch(() => {
        /* did-fail-load reports the error */
      })
    }
    this.publish()
    this.scheduleSave()
  }

  back(tabId: string): void {
    const wc = this.views.get(tabId)?.webContents
    if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
  }

  forward(tabId: string): void {
    const wc = this.views.get(tabId)?.webContents
    if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
  }

  reload(tabId: string, ignoreCache = false): void {
    const wc = this.views.get(tabId)?.webContents
    if (!wc) return
    const tab = this.tabs.get(tabId)
    if (tab) {
      tab.error = undefined
      tab.crashed = false
    }
    if (ignoreCache) wc.reloadIgnoringCache()
    else wc.reload()
    this.publish()
  }

  stop(tabId: string): void {
    this.views.get(tabId)?.webContents.stop()
  }

  toggleDevTools(): void {
    const wc = this.activeTabId ? this.views.get(this.activeTabId)?.webContents : undefined
    if (!wc) return
    if (wc.isDevToolsOpened()) wc.closeDevTools()
    else wc.openDevTools({ mode: 'detach' })
  }

  zoom(delta: number | 'reset'): void {
    const wc = this.activeTabId ? this.views.get(this.activeTabId)?.webContents : undefined
    if (!wc) return
    if (delta === 'reset') wc.setZoomLevel(0)
    else wc.setZoomLevel(Math.max(-5, Math.min(5, wc.getZoomLevel() + delta)))
  }

  // --- Layout -------------------------------------------------------------

  setContentBounds(bounds: { x: number; y: number; width: number; height: number }): void {
    this.bounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    }
    for (const view of this.views.values()) view.setBounds(this.bounds)
    this.applyVisibility()
  }

  setContentVisible(visible: boolean): void {
    this.layoutVisible = visible
    this.applyVisibility()
  }

  private applyVisibility(): void {
    for (const [id, view] of this.views) {
      const tab = this.tabs.get(id)
      view.setVisible(
        this.layoutVisible &&
          id === this.activeTabId &&
          tab?.kind === 'web' &&
          this.bounds.width > 0 &&
          this.bounds.height > 0,
      )
    }
  }

  // --- Orbits -------------------------------------------------------------

  addOrbit(orbit: OrbitInfo): void {
    this.orbits = [...this.orbits, orbit]
    this.createTab({ url: HOME_URL, orbitId: orbit.id, activate: true })
  }

  syncOrbits(): void {
    this.orbits = this.deps.store.listOrbits()
    this.publish()
  }

  // --- Settings -----------------------------------------------------------

  updateSettings(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch }
    this.deps.store.saveSettings(this.settings)
    this.publish()
    return this.settings
  }

  // --- Creation heuristics ------------------------------------------------

  private ensureView(tab: TabInfo): WebContentsView {
    const existing = this.views.get(tab.id)
    if (existing) return existing

    const partition = tab.incognito ? 'orbit-incognito' : `persist:orbit-${tab.orbitId}`
    this.configureSession(partition)

    const view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webviewTag: false,
        safeDialogs: true,
        spellcheck: true,
        backgroundThrottling: true,
      },
    })
    view.setBackgroundColor(this.deps.themeBackground())
    this.views.set(tab.id, view)
    this.deps.window.contentView.addChildView(view)
    view.setBounds(this.bounds)
    view.setVisible(false)
    this.wire(tab, view)

    const url = isInternalUrl(tab.url) ? aboutBlank() : tab.url
    view.webContents.loadURL(url).catch(() => {
      /* did-fail-load handles this */
    })
    return view
  }

  private wire(tab: TabInfo, view: WebContentsView): void {
    const wc = view.webContents

    wc.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        this.createTab({
          url,
          orbitId: tab.orbitId,
          activate: true,
          incognito: tab.incognito,
        })
      }
      return { action: 'deny' }
    })

    wc.on('will-navigate', (event, url) => {
      if (!/^https?:\/\//i.test(url)) event.preventDefault()
    })

    wc.on('will-attach-webview', (event) => event.preventDefault())

    wc.on('did-start-loading', () => {
      tab.loading = true
      tab.error = undefined
      this.publish()
    })

    wc.on('did-stop-loading', () => {
      tab.loading = false
      this.syncHistory(tab, wc)
      this.deps.shield.applyCosmetics(tab, wc)
      this.publish()
    })

    wc.on('page-title-updated', (_event, title) => {
      tab.title = title || tab.title
      this.deps.store.updateVisitTitle(tab.url, tab.title)
      this.publish()
    })

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (favicons[0]) {
        tab.faviconUrl = favicons[0]
        this.publish()
      }
    })

    wc.on('did-navigate', (_event, url) => {
      tab.url = url
      tab.error = undefined
      tab.loading = false
      this.syncHistory(tab, wc)
      this.publish()
      this.scheduleSave()
    })

    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isMainFrame) return
      tab.url = url
      this.syncHistory(tab, wc)
      this.publish()
    })

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return
      tab.loading = false
      tab.error = errorDescription
      if (validatedUrl) tab.url = validatedUrl
      this.publish()
    })

    wc.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return
      tab.loading = false
      tab.crashed = true
      this.publish()
    })

    wc.on('before-input-event', (event, input) => {
      const command = shortcutFor(input)
      if (command) {
        event.preventDefault()
        this.deps.onCommand(command)
      }
    })

    wc.on('context-menu', (event) => {
      // WebContentsView context menus arrive here; the renderer owns custom
      // menus in a later milestone. Keep Chromium's default in the meantime.
      void event
    })
  }

  private syncHistory(tab: TabInfo, wc: WebContents): void {
    const url = wc.getURL()
    if (!url.startsWith('http://') && !url.startsWith('https://')) return
    tab.canGoBack = wc.navigationHistory.canGoBack()
    tab.canGoForward = wc.navigationHistory.canGoForward()
    if (tab.incognito) return
    const last = this.historyGuard.get(url) ?? 0
    const now = Date.now()
    if (now - last < 1500) return
    this.historyGuard.set(url, now)
    this.deps.store.addVisit(url, tab.title === 'New tab' ? '' : tab.title)
  }

  private configureSession(partition: string): void {
    if (this.sessions.has(partition)) return
    this.sessions.add(partition)
    const ses: Session = session.fromPartition(partition)

    this.deps.shield.configureSession(ses)

    // Default deny. A remembered per-site decision overrides it; otherwise
    // the renderer surfaces a Shield prompt. Remote content never gets a
    // permission without an explicit user decision.
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      const tab = this.tabForWebContentsId(wc.id)
      const requestingUrl = (details as { requestingUrl?: string }).requestingUrl ?? tab?.url ?? ''
      const origin = originOf(requestingUrl)
      if (!origin || !tab) {
        callback(false)
        return
      }
      const remembered = this.deps.store.getPermissionRule(origin, permission)
      if (remembered) {
        callback(remembered.decision === 'allow')
        return
      }
      this.deps.shield
        .requestPermission(tab.id, origin, permission)
        .then(callback)
        .catch(() => callback(false))
    })
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
      const origin = originOf(requestingOrigin ?? '')
      if (!origin) return false
      return this.deps.store.getPermissionRule(origin, permission)?.decision === 'allow'
    })
  }

  private destroyView(tabId: string): void {
    const view = this.views.get(tabId)
    if (!view) return
    this.views.delete(tabId)
    try {
      view.setVisible(false)
      this.deps.window.contentView.removeChildView(view)
      view.webContents.close()
    } catch {
      /* already destroyed */
    }
  }

  // --- Persistence / events ----------------------------------------------

  private publish(): void {
    if (this.publishTimer) return
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null
      this.deps.onStateChange()
    }, 8)
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flushSession()
    }, 500)
  }

  flushSession(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    const tabs = this.orderedTabs().filter((tab) => !tab.incognito)
    const activeByOrbit = new Map<string, string | null>()
    for (const [orbitId, activeTabId] of this.activeByOrbit) {
      const active = activeTabId ? this.tabs.get(activeTabId) : null
      activeByOrbit.set(orbitId, active && !active.incognito ? activeTabId : null)
    }
    this.deps.store.saveSession(tabs, activeByOrbit)
  }

  private async clearIncognitoSessionIfUnused(): Promise<void> {
    const hasIncognito = [...this.tabs.values()].some((tab) => tab.incognito)
    if (hasIncognito) return
    const ses = session.fromPartition('orbit-incognito')
    await Promise.allSettled([
      ses.clearStorageData(),
      ses.clearCache(),
      ses.clearHostResolverCache(),
    ])
  }

  dispose(): void {
    this.flushSession()
    for (const id of [...this.views.keys()]) this.destroyView(id)
  }
}

function aboutBlank(): string {
  return 'about:blank'
}

function titleForInternal(url: string): string {
  const parsed = parseInternalUrl(url)
  return parsed ? (INTERNAL_TITLES[parsed.page] ?? 'Orbit') : 'Orbit'
}
