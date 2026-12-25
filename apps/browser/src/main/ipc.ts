import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import {
  invokeSchemas,
  type CommandName,
  type InvokeArgs,
  type InvokeChannel,
  type InvokeResults,
} from '@orbit/ipc-contract'
import {
  accentById,
  buildSuggestions,
  createTranslator,
  originOf,
  resolveLanguage,
  type SuggestionSource,
} from '@orbit/shared'
import type { AiSecretStore } from './ai-secrets'
import { transcribeAudio } from './ai-stt'
import type { AssistantService } from './ai'
import type { ShieldService } from './adblock'
import { LocalSearchIndex } from './search-index'
import type { OrbitDatabase, ProfileStore } from './storage'
import type { TabManager } from './tabs'

export interface IpcContext {
  window: BrowserWindow
  manager: TabManager
  store: ProfileStore
  shield: ShieldService
  db: OrbitDatabase
  ai: AssistantService
  aiSecrets: AiSecretStore
  runCommand: (name: CommandName) => void
}

export function registerIpc({
  window,
  manager,
  store,
  shield,
  db,
  ai,
  aiSecrets,
  runCommand,
}: IpcContext): () => void {
  const handlers: InvokeChannel[] = []
  const searchIndex = new LocalSearchIndex(store, manager)

  const handle = <C extends InvokeChannel>(
    channel: C,
    fn: (args: InvokeArgs<C>) => InvokeResults[C] | Promise<InvokeResults[C]>,
  ) => {
    handlers.push(channel)
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, raw: unknown) => {
      if (event.sender !== window.webContents) {
        throw new Error('unauthorized sender')
      }
      const parsed = invokeSchemas[channel].safeParse(raw)
      if (!parsed.success) {
        throw new Error(`invalid payload for ${channel}`)
      }
      return fn(parsed.data as InvokeArgs<C>)
    })
  }

  handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    locale: app.getLocale(),
    userDataPath: app.getPath('userData'),
  }))

  handle('state:get', () => manager.snapshot())

  handle('window:minimize', () => {
    window.minimize()
  })

  handle('window:toggle-maximize', () => {
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })

  handle('window:close', () => {
    window.close()
  })

  handle('layout:set-bounds', (bounds) => {
    manager.setContentBounds(bounds)
  })

  handle('layout:set-visible', ({ visible }) => {
    manager.setContentVisible(visible)
  })

  handle('command:run', ({ command }) => {
    runCommand(command)
  })

  handle('tabs:create', (options) => manager.createTab(options ?? {}))
  handle('tabs:close', ({ tabId }) => manager.closeTab(tabId))
  handle('tabs:activate', ({ tabId }) => manager.activateTab(tabId))
  handle('tabs:navigate', ({ tabId, input }) => {
    manager.navigate(tabId, input)
  })
  handle('tabs:back', ({ tabId }) => manager.back(tabId))
  handle('tabs:forward', ({ tabId }) => manager.forward(tabId))
  handle('tabs:reload', ({ tabId }) => manager.reload(tabId))
  handle('tabs:stop', ({ tabId }) => manager.stop(tabId))
  handle('tabs:pin', ({ tabId, pinned }) => manager.setPinned(tabId, pinned))
  handle('tabs:move-to-orbit', ({ tabId, orbitId }) => manager.moveTabToOrbit(tabId, orbitId))

  handle('orbits:create', ({ name, accentId }) => {
    const accent = accentById(accentId)
    const orbit = store.createOrbit(name, { id: accent.id, seed: accent.seed })
    manager.addOrbit(orbit)
    return orbit
  })

  handle('orbits:activate', ({ orbitId }) => manager.activateOrbit(orbitId))

  handle('orbits:update', ({ orbitId, name, accentId }) => {
    const accent = accentId ? accentById(accentId) : undefined
    store.updateOrbit(orbitId, { name, accentId, seed: accent?.seed })
    manager.syncOrbits()
    return manager.orbits.find((orbit) => orbit.id === orbitId)!
  })

  handle('omnibox:suggest', ({ query }) => {
    const settings = manager.settings
    const language = resolveLanguage(
      settings.language === 'system' ? app.getLocale() : settings.language,
    )
    const t = createTranslator(language)
    const trimmed = query.trim()
    const searchTemplate = settings.searchTemplate
    const searchUrl = (value: string) =>
      searchTemplate.includes('%s')
        ? searchTemplate.replace('%s', encodeURIComponent(value))
        : searchTemplate

    if (trimmed) {
      // M4: local index provides ranked matches from history/bookmarks/tabs.
      const local = searchIndex.search(trimmed, 7)
      return [
        {
          id: 'orbit-search',
          kind: 'search' as const,
          title: t('omnibox.searchOrbit', { query: trimmed }),
          url: searchUrl(trimmed),
          score: 0,
        },
        ...local,
      ]
    }

    const sources: SuggestionSource[] = [
      ...store.historyForSuggestions(200).map((entry) => ({
        kind: 'history' as const,
        title: entry.title,
        url: entry.url,
        visitedAt: entry.visitedAt,
        visitCount: entry.visitCount ?? 1,
        id: `history-${entry.id}`,
      })),
      ...manager.orderedTabs().map((tab) => ({
        kind: 'tab' as const,
        title: tab.title,
        url: tab.url,
        faviconUrl: tab.faviconUrl,
        id: `tab-${tab.id}`,
      })),
    ]

    return buildSuggestions({
      query,
      sources,
      searchUrl,
      searchLabel: (value) => t('omnibox.searchOrbit', { query: value }),
    })
  })

  handle('search:local', ({ query, limit }) => searchIndex.search(query, limit))

  handle('search:web', async ({ query, limit }) => {
    const endpoint = process.env.ORBIT_SEARCH_API ?? 'http://127.0.0.1:4174'
    const trimmed = query.trim()
    if (!trimmed) return { results: [], available: false }
    try {
      const url = new URL('/api/search', endpoint)
      url.searchParams.set('q', trimmed)
      url.searchParams.set('limit', String(limit))
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) })
      if (!response.ok) return { results: [], available: false }
      const data = (await response.json()) as {
        results?: Array<{
          id?: string
          url: string
          title: string
          snippet?: string
          score?: number
        }>
        source?: string
      }
      const results = (data.results ?? []).map((item) => ({
        id: `web:${item.id ?? item.url}`,
        kind: 'search' as const,
        title: item.title || item.url,
        url: item.url,
        subtitle: item.snippet || item.url,
        score: item.score ?? 0,
      }))
      return { results, available: true, source: data.source }
    } catch {
      return { results: [], available: false }
    }
  })

  handle('search:status', async () => {
    const endpoint = process.env.ORBIT_SEARCH_API ?? 'http://127.0.0.1:4174'
    let web: { available: boolean; docs?: number; queued?: number; endpoint: string } = {
      available: false,
      endpoint,
    }
    try {
      const res = await fetch(new URL('/api/health', endpoint), {
        signal: AbortSignal.timeout(800),
      })
      if (res.ok) {
        const data = (await res.json()) as { docs?: number; queued?: number }
        web = { available: true, docs: data.docs, queued: data.queued, endpoint }
      }
    } catch {
      // search service not running; keep unavailable
    }
    return { local: { documents: searchIndex.size() }, web }
  })

  handle('omnibox:open', ({ input, newTab }) => {
    manager.openFromOmnibox(input, newTab ?? false)
  })

  handle('history:search', ({ query, limit, offset }) => store.searchHistory(query, limit, offset))
  handle('history:clear', () => store.clearHistory())
  handle('history:remove', ({ id }) => store.removeHistory(id))
  handle('history:top', ({ limit }) => store.topSites(limit))

  handle('bookmarks:list', (options) => store.listBookmarks(options?.query ?? ''))
  handle('bookmarks:find', ({ url }) => store.isBookmarked(url))
  handle('bookmarks:toggle', ({ url, title }) => ({
    bookmarked: store.toggleBookmark(url, title),
  }))
  handle('bookmarks:remove', ({ id }) => store.removeBookmark(id))

  handle('settings:update', (patch) => {
    const settings = manager.updateSettings(patch)
    db.flush()
    return settings
  })

  const requestedOrigin = (raw?: string): string => raw ?? originOf(manager.activeTab()?.url ?? '')

  handle('shield:status', (args) => shield.status(requestedOrigin(args?.origin)))
  handle('shield:set-site', ({ origin, enabled }) => {
    const status = shield.setSiteEnabled(origin, enabled)
    db.flush()
    return status
  })
  handle('shield:reset-site', ({ origin }) => {
    const status = shield.resetSite(origin)
    db.flush()
    return status
  })
  handle('shield:set-list', ({ listId, enabled }) => {
    const lists = shield.setListEnabled(listId, enabled)
    db.flush()
    return lists
  })
  handle('shield:permissions', ({ origin }) => shield.permissions(origin))
  handle('shield:resolve-permission', ({ requestId, decision, remember }) => {
    shield.resolvePermission(requestId, decision, remember ?? false)
    db.flush()
  })

  handle('ai:ask', ({ prompt }) => ai.ask(prompt))
  handle('ai:transcribe', ({ audioBase64, language }) =>
    transcribeAudio({
      audioBase64,
      language,
      settings: manager.settings,
      apiKey: aiSecrets.get(),
    }),
  )
  handle('ai:cancel', () => ai.cancel())
  handle('ai:reset', () => ai.reset())
  handle('ai:history', () => ai.history())
  handle('ai:status', () => ({ busy: ai.isBusy, mode: manager.settings.aiMode }))
  handle('ai:has-api-key', () => aiSecrets.status())
  handle('ai:set-api-key', ({ apiKey }) => aiSecrets.set(apiKey))
  handle('ai:clear-api-key', () => aiSecrets.clear())

  return () => {
    for (const channel of handlers) ipcMain.removeHandler(channel)
  }
}
