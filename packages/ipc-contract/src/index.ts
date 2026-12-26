/**
 * The single source of truth for everything that crosses a process boundary.
 * Every renderer → main payload is validated against these schemas in the main
 * process before a handler can see it.
 */
import { z } from 'zod'
import {
  AI_PROVIDERS,
  COMMAND_NAMES,
  VISI_CHARACTERS,
  type AiEvent,
  type AiKeyStatus,
  type AiMessage,
  type AiTranscription,
  type BookmarkEntry,
  type BrowserSnapshot,
  type CommandName,
  type FilterListStatus,
  type HistoryEntry,
  type OrbitInfo,
  type PermissionRequest,
  type SearchStatus,
  type Settings,
  type ShieldStatus,
  type SitePermissionRule,
  type Suggestion,
  type TabInfo,
  type WindowInfo,
} from '@orbit/shared'

const shortText = z.string().min(1).max(200)
const url = z.string().min(1).max(8192)

export const invokeSchemas = {
  'app:info': z.undefined(),
  'state:get': z.undefined(),

  'window:minimize': z.undefined(),
  'window:toggle-maximize': z.undefined(),
  'window:close': z.undefined(),

  'layout:set-bounds': z.object({
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().min(0),
    height: z.number().finite().min(0),
  }),
  'layout:set-visible': z.object({ visible: z.boolean() }),

  'command:run': z.object({ command: z.enum(COMMAND_NAMES) }),

  'tabs:create': z
    .object({
      url: url.optional(),
      orbitId: z.string().max(64).optional(),
      activate: z.boolean().optional(),
      background: z.boolean().optional(),
      incognito: z.boolean().optional(),
    })
    .optional(),
  'tabs:close': z.object({ tabId: z.string().max(64) }),
  'tabs:activate': z.object({ tabId: z.string().max(64) }),
  'tabs:navigate': z.object({
    tabId: z.string().max(64),
    input: z.string().min(1).max(8192),
  }),
  'tabs:back': z.object({ tabId: z.string().max(64) }),
  'tabs:forward': z.object({ tabId: z.string().max(64) }),
  'tabs:reload': z.object({ tabId: z.string().max(64) }),
  'tabs:stop': z.object({ tabId: z.string().max(64) }),
  'tabs:pin': z.object({ tabId: z.string().max(64), pinned: z.boolean() }),
  'tabs:move-to-orbit': z.object({
    tabId: z.string().max(64),
    orbitId: z.string().max(64),
  }),

  'orbits:create': z.object({ name: shortText, accentId: z.string().max(64) }),
  'orbits:activate': z.object({ orbitId: z.string().max(64) }),
  'orbits:update': z.object({
    orbitId: z.string().max(64),
    name: shortText.optional(),
    accentId: z.string().max(64).optional(),
  }),

  'omnibox:suggest': z.object({ query: z.string().max(500) }),
  'omnibox:open': z.object({
    input: z.string().min(1).max(8192),
    newTab: z.boolean().optional(),
  }),
  'search:local': z.object({
    query: z.string().max(500),
    limit: z.number().int().min(1).max(100).default(20),
  }),
  'search:web': z.object({
    query: z.string().max(500),
    limit: z.number().int().min(1).max(50).default(10),
  }),
  'search:status': z.undefined(),

  'history:search': z.object({
    query: z.string().max(500),
    limit: z.number().int().min(1).max(500).default(100),
    offset: z.number().int().min(0).default(0),
  }),
  'history:clear': z.undefined(),
  'history:remove': z.object({ id: z.number().int().positive() }),

  'bookmarks:list': z.object({ query: z.string().max(500).optional() }).optional(),
  'bookmarks:find': z.object({ url }),
  'bookmarks:toggle': z.object({ url, title: z.string().max(1000) }),
  'bookmarks:remove': z.object({ id: z.number().int().positive() }),
  'history:top': z.object({ limit: z.number().int().min(1).max(24).default(8) }),

  'settings:update': z
    .object({
      theme: z.enum(['system', 'light', 'dark', 'eclipse']).optional(),
      language: z.enum(['system', 'en', 'fr', 'ja']).optional(),
      tabLayout: z.enum(['vertical', 'horizontal']).optional(),
      searchTemplate: z.string().min(1).max(2048).optional(),
      showBookmarksBar: z.boolean().optional(),
      glass: z.enum(['fog', 'liquid']).optional(),
      shieldEnabled: z.boolean().optional(),
      aiMode: z.enum(['demo', 'byok']).optional(),
      aiProvider: z.enum(AI_PROVIDERS).optional(),
      aiModel: z.string().min(1).max(200).optional(),
      aiEndpoint: z.string().max(2048).optional(),
      aiCharacter: z.enum(VISI_CHARACTERS).optional(),
      aiPageInteraction: z.boolean().optional(),
      aiVoiceListening: z.boolean().optional(),
      aiVoiceLanguage: z.enum(['auto', 'en', 'fr', 'ja']).optional(),
    })
    .strict(),

  'ai:ask': z.object({ prompt: z.string().min(1).max(4000) }),
  'ai:transcribe': z.object({
    audioBase64: z.string().min(32).max(1_200_000),
    language: z.enum(['en', 'fr', 'ja']).default('en'),
  }),
  'ai:cancel': z.undefined(),
  'ai:reset': z.undefined(),
  'ai:history': z.undefined(),
  'ai:status': z.undefined(),
  'ai:has-api-key': z.undefined(),
  'ai:set-api-key': z.object({ apiKey: z.string().min(1).max(4096) }),
  'ai:clear-api-key': z.undefined(),

  'shield:status': z.object({ origin: url.optional() }).optional(),
  'shield:set-site': z.object({ origin: url, enabled: z.boolean() }),
  'shield:reset-site': z.object({ origin: url }),
  'shield:set-list': z.object({ listId: shortText, enabled: z.boolean() }),
  'shield:resolve-permission': z.object({
    requestId: shortText,
    decision: z.enum(['allow', 'deny']),
    remember: z.boolean().optional(),
  }),
  'shield:permissions': z.object({ origin: url }),
} satisfies Record<string, z.ZodTypeAny>

export type InvokeChannel = keyof typeof invokeSchemas
export type InvokeArgs<C extends InvokeChannel> = z.infer<(typeof invokeSchemas)[C]>

export const eventNames = {
  state: 'orbit:state',
  command: 'orbit:command',
  permissionRequest: 'orbit:permission-request',
  aiEvent: 'orbit:ai-event',
} as const

/** Keyboard commands. Defined in shared so renderer and main agree. */
export type { CommandName } from '@orbit/shared'

export interface CommandPayload {
  name: CommandName
}

/** Return types of the invoke channels, so preload + renderer agree. */
export interface InvokeResults {
  'app:info': WindowInfo
  'state:get': BrowserSnapshot
  'window:minimize': void
  'window:toggle-maximize': void
  'window:close': void
  'layout:set-bounds': void
  'layout:set-visible': void
  'command:run': void
  'tabs:create': TabInfo | null
  'tabs:close': void
  'tabs:activate': void
  'tabs:navigate': void
  'tabs:back': void
  'tabs:forward': void
  'tabs:reload': void
  'tabs:stop': void
  'tabs:pin': void
  'tabs:move-to-orbit': void
  'orbits:create': OrbitInfo
  'orbits:activate': void
  'orbits:update': OrbitInfo
  'omnibox:suggest': Suggestion[]
  'omnibox:open': void
  'search:local': Suggestion[]
  'search:web': { results: Suggestion[]; available: boolean; source?: string }
  'search:status': SearchStatus
  'history:search': { items: HistoryEntry[]; total: number }
  'history:clear': void
  'history:remove': void
  'history:top': { url: string; title: string; visitCount: number }[]
  'bookmarks:list': BookmarkEntry[]
  'bookmarks:find': boolean
  'bookmarks:toggle': { bookmarked: boolean }
  'bookmarks:remove': void
  'settings:update': Settings
  'shield:status': ShieldStatus
  'shield:set-site': ShieldStatus
  'shield:reset-site': ShieldStatus
  'shield:set-list': FilterListStatus[]
  'shield:resolve-permission': void
  'shield:permissions': SitePermissionRule[]
  'ai:ask': void
  'ai:transcribe': AiTranscription
  'ai:cancel': void
  'ai:reset': void
  'ai:history': AiMessage[]
  'ai:status': { busy: boolean; mode: Settings['aiMode'] }
  'ai:has-api-key': AiKeyStatus
  'ai:set-api-key': AiKeyStatus
  'ai:clear-api-key': AiKeyStatus
}

export type {
  AiEvent,
  AiKeyStatus,
  AiMessage,
  AiTranscription,
  BookmarkEntry,
  BrowserSnapshot,
  FilterListStatus,
  HistoryEntry,
  OrbitInfo,
  PermissionRequest,
  Settings,
  ShieldStatus,
  SitePermissionRule,
  Suggestion,
  TabInfo,
}

/** The only object exposed to the renderer via contextBridge. */
export interface OrbitBridge {
  getState(): Promise<BrowserSnapshot>
  onState(listener: (snapshot: BrowserSnapshot) => void): () => void
  onCommand(listener: (command: CommandPayload) => void): () => void
  appInfo(): Promise<WindowInfo>
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    close(): Promise<void>
  }
  layout: {
    setBounds(bounds: { x: number; y: number; width: number; height: number }): Promise<void>
    setVisible(visible: boolean): Promise<void>
  }
  commands: {
    run(command: CommandName): Promise<void>
  }
  tabs: {
    create(options?: {
      url?: string
      orbitId?: string
      activate?: boolean
      background?: boolean
      incognito?: boolean
    }): Promise<TabInfo | null>
    close(tabId: string): Promise<void>
    activate(tabId: string): Promise<void>
    navigate(tabId: string, input: string): Promise<void>
    back(tabId: string): Promise<void>
    forward(tabId: string): Promise<void>
    reload(tabId: string): Promise<void>
    stop(tabId: string): Promise<void>
    pin(tabId: string, pinned: boolean): Promise<void>
    moveToOrbit(tabId: string, orbitId: string): Promise<void>
  }
  orbits: {
    create(name: string, accentId: string): Promise<OrbitInfo>
    activate(orbitId: string): Promise<void>
    update(orbitId: string, patch: { name?: string; accentId?: string }): Promise<OrbitInfo>
  }
  omnibox: {
    suggest(query: string): Promise<Suggestion[]>
    open(input: string, newTab?: boolean): Promise<void>
  }
  search: {
    local(query: string, limit?: number): Promise<Suggestion[]>
    web(
      query: string,
      limit?: number,
    ): Promise<{ results: Suggestion[]; available: boolean; source?: string }>
    status(): Promise<SearchStatus>
  }
  history: {
    search(
      query: string,
      limit?: number,
      offset?: number,
    ): Promise<{ items: HistoryEntry[]; total: number }>
    clear(): Promise<void>
    remove(id: number): Promise<void>
    top(limit?: number): Promise<{ url: string; title: string; visitCount: number }[]>
  }
  bookmarks: {
    list(query?: string): Promise<BookmarkEntry[]>
    find(url: string): Promise<boolean>
    toggle(url: string, title: string): Promise<{ bookmarked: boolean }>
    remove(id: number): Promise<void>
  }
  settings: {
    update(patch: Partial<Settings>): Promise<Settings>
  }
  shield: {
    status(origin?: string): Promise<ShieldStatus>
    setSiteEnabled(origin: string, enabled: boolean): Promise<ShieldStatus>
    resetSite(origin: string): Promise<ShieldStatus>
    setListEnabled(listId: string, enabled: boolean): Promise<FilterListStatus[]>
    permissions(origin: string): Promise<SitePermissionRule[]>
    resolvePermission(
      requestId: string,
      decision: 'allow' | 'deny',
      remember?: boolean,
    ): Promise<void>
  }
  onPermissionRequest(listener: (request: PermissionRequest) => void): () => void
  ai: {
    ask(prompt: string): Promise<void>
    transcribe(audioBase64: string, language?: 'en' | 'fr' | 'ja'): Promise<AiTranscription>
    cancel(): Promise<void>
    reset(): Promise<void>
    history(): Promise<AiMessage[]>
    status(): Promise<{ busy: boolean; mode: Settings['aiMode'] }>
    hasApiKey(): Promise<AiKeyStatus>
    setApiKey(apiKey: string): Promise<AiKeyStatus>
    clearApiKey(): Promise<AiKeyStatus>
  }
  onAiEvent(listener: (event: AiEvent) => void): () => void
}
