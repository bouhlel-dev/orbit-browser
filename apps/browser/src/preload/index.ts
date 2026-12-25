import { contextBridge, ipcRenderer } from 'electron'
import type {
  AiEvent,
  BrowserSnapshot,
  CommandPayload,
  InvokeArgs,
  InvokeChannel,
  InvokeResults,
  OrbitBridge,
  PermissionRequest,
} from '@orbit/ipc-contract'

const STATE_EVENT = 'orbit:state'
const COMMAND_EVENT = 'orbit:command'
const PERMISSION_EVENT = 'orbit:permission-request'
const AI_EVENT = 'orbit:ai-event'

function invoke<C extends InvokeChannel>(
  channel: C,
  args: InvokeArgs<C>,
): Promise<InvokeResults[C]> {
  return ipcRenderer.invoke(channel, args) as Promise<InvokeResults[C]>
}

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => ipcRenderer.removeListener(channel, wrapped)
}

const api: OrbitBridge = {
  getState: () => invoke('state:get', undefined),
  onState: (listener: (snapshot: BrowserSnapshot) => void) =>
    subscribe<BrowserSnapshot>(STATE_EVENT, listener),
  onCommand: (listener: (command: CommandPayload) => void) =>
    subscribe<CommandPayload>(COMMAND_EVENT, listener),
  appInfo: () => invoke('app:info', undefined),
  window: {
    minimize: () => invoke('window:minimize', undefined),
    toggleMaximize: () => invoke('window:toggle-maximize', undefined),
    close: () => invoke('window:close', undefined),
  },
  layout: {
    setBounds: (bounds) => invoke('layout:set-bounds', bounds),
    setVisible: (visible) => invoke('layout:set-visible', { visible }),
  },
  commands: {
    run: (command) => invoke('command:run', { command }),
  },
  tabs: {
    create: (options) => invoke('tabs:create', options),
    close: (tabId) => invoke('tabs:close', { tabId }),
    activate: (tabId) => invoke('tabs:activate', { tabId }),
    navigate: (tabId, input) => invoke('tabs:navigate', { tabId, input }),
    back: (tabId) => invoke('tabs:back', { tabId }),
    forward: (tabId) => invoke('tabs:forward', { tabId }),
    reload: (tabId) => invoke('tabs:reload', { tabId }),
    stop: (tabId) => invoke('tabs:stop', { tabId }),
    pin: (tabId, pinned) => invoke('tabs:pin', { tabId, pinned }),
    moveToOrbit: (tabId, orbitId) => invoke('tabs:move-to-orbit', { tabId, orbitId }),
  },
  orbits: {
    create: (name, accentId) => invoke('orbits:create', { name, accentId }),
    activate: (orbitId) => invoke('orbits:activate', { orbitId }),
    update: (orbitId, patch) => invoke('orbits:update', { orbitId, ...patch }),
  },
  omnibox: {
    suggest: (query) => invoke('omnibox:suggest', { query }),
    open: (input, newTab) => invoke('omnibox:open', { input, newTab }),
  },
  search: {
    local: (query, limit) => invoke('search:local', { query, limit: limit ?? 20 }),
    web: (query, limit) => invoke('search:web', { query, limit: limit ?? 10 }),
    status: () => invoke('search:status', undefined),
  },
  history: {
    search: (query, limit = 100, offset = 0) => invoke('history:search', { query, limit, offset }),
    clear: () => invoke('history:clear', undefined),
    remove: (id) => invoke('history:remove', { id }),
    top: (limit = 8) => invoke('history:top', { limit }),
  },
  bookmarks: {
    list: (query) => invoke('bookmarks:list', query === undefined ? undefined : { query }),
    find: (url) => invoke('bookmarks:find', { url }),
    toggle: (url, title) => invoke('bookmarks:toggle', { url, title }),
    remove: (id) => invoke('bookmarks:remove', { id }),
  },
  settings: {
    update: (patch) => invoke('settings:update', patch),
  },
  shield: {
    status: (origin) => invoke('shield:status', origin === undefined ? undefined : { origin }),
    setSiteEnabled: (origin, enabled) => invoke('shield:set-site', { origin, enabled }),
    resetSite: (origin) => invoke('shield:reset-site', { origin }),
    setListEnabled: (listId, enabled) => invoke('shield:set-list', { listId, enabled }),
    permissions: (origin) => invoke('shield:permissions', { origin }),
    resolvePermission: (requestId, decision, remember) =>
      invoke('shield:resolve-permission', { requestId, decision, remember }),
  },
  onPermissionRequest: (listener) => subscribe<PermissionRequest>(PERMISSION_EVENT, listener),
  ai: {
    ask: (prompt) => invoke('ai:ask', { prompt }),
    transcribe: (audioBase64, language = 'en') =>
      invoke('ai:transcribe', { audioBase64, language }),
    cancel: () => invoke('ai:cancel', undefined),
    reset: () => invoke('ai:reset', undefined),
    history: () => invoke('ai:history', undefined),
    status: () => invoke('ai:status', undefined),
    hasApiKey: () => invoke('ai:has-api-key', undefined),
    setApiKey: (apiKey) => invoke('ai:set-api-key', { apiKey }),
    clearApiKey: () => invoke('ai:clear-api-key', undefined),
  },
  onAiEvent: (listener) => subscribe<AiEvent>(AI_EVENT, listener),
}

contextBridge.exposeInMainWorld('orbit', api)
