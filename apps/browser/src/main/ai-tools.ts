import type { AiMessage, BrowserSnapshot, Suggestion } from '@orbit/shared'
import type { TabManager } from './tabs'
import type { ProfileStore } from './storage'

export interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/**
 * The `express` tool matches visi-react's `expressTool` schema. Its PAD axes
 * (pleasure / arousal / dominance) are rendered by the chrome renderer using
 * the official `expressTool(visi).run(args)`.
 */
export const EXPRESS_TOOL: ToolDefinition = {
  name: 'express',
  description:
    'Shows how you feel on your face in the interface, and a gesture with it if you give one. Call it when your feeling changes. Keep writing your reply as usual. The feeling is three numbers from -1 to 1: pleasure, arousal, dominance. Landmarks: calm (0.7, -1, 0.4), warm (0.5, 0, 0.25), curious (1, 1, -1), unsure (-0.25, 0.25, -0.5), delighted (1, 1, 1), startled (-1, 1, -1), angry (-1, 1, 1), deflated (-1, -1, -1), docile (1, -1, -1), disdainful (-1, -1, 1), neutral (0, 0, 0).',
  parameters: {
    type: 'object',
    properties: {
      pleasure: { type: 'number', description: '-1 (unhappy) to 1 (happy)' },
      arousal: { type: 'number', description: '-1 (still) to 1 (alert)' },
      dominance: { type: 'number', description: '-1 (yielding) to 1 (in control)' },
      hold: { type: 'number', description: 'Seconds to hold the feeling, 0.3 to 60' },
      gesture: {
        type: 'string',
        enum: [
          'up-nod',
          'hard-nod',
          'soft-nod',
          'small-beat',
          'eye-lead',
          'body-lift',
          'reverse',
          'gap',
          'hold',
          'take',
          'shake',
          'tilt',
          'look-away',
          'glance',
          'lean-in',
        ],
      },
    },
    required: ['pleasure', 'arousal', 'dominance'],
    additionalProperties: false,
  },
}

export const NAVIGATION_TOOLS: ToolDefinition[] = [
  {
    name: 'get_state',
    description: 'Inspect open tabs, active tab, orbits and assistant capabilities.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'navigate',
    description: 'Navigate the active tab (or a new tab) to a URL or search query.',
    parameters: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'URL or search query' },
        newTab: { type: 'boolean', description: 'Open in a new tab instead' },
      },
      required: ['input'],
      additionalProperties: false,
    },
  },
  {
    name: 'new_tab',
    description: 'Open a new tab, optionally at a URL or inside a named Orbit.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        orbitId: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'close_tab',
    description: 'Close a tab (defaults to the active tab).',
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'activate_tab',
    description: 'Switch to an existing tab by its id.',
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'switch_orbit',
    description: 'Switch to an Orbit by its id or name.',
    parameters: {
      type: 'object',
      properties: { orbitId: { type: 'string', description: 'Orbit id or name' } },
      required: ['orbitId'],
      additionalProperties: false,
    },
  },
  {
    name: 'back',
    description: 'Go back in tab history.',
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'forward',
    description: 'Go forward in tab history.',
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'reload',
    description: 'Reload a tab.',
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'bookmarks',
    description: 'List, add or remove bookmarks.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'remove'] },
        query: { type: 'string' },
        url: { type: 'string' },
        title: { type: 'string' },
        id: { type: 'number' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'history',
    description: 'Search browsing history or list top sites.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['search', 'top'] },
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'local_search',
    description: 'Search the local index of history, bookmarks and open tabs.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'web_search',
    description: 'Search the local Orbit web index when the search service is running.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
]

export const PAGE_TOOLS: ToolDefinition[] = [
  {
    name: 'read_page',
    description:
      'Read the visible text, title and URL of the active web page. Only available when page interaction is enabled.',
    parameters: {
      type: 'object',
      properties: { maxChars: { type: 'number', description: '500 to 12000' } },
      additionalProperties: false,
    },
  },
  {
    name: 'page_action',
    description:
      'Interact with the active web page: click an element by selector or text, type into a field, or scroll. Only fixed safe operations are allowed; never pass JavaScript code.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['click', 'type', 'scroll'] },
        selector: { type: 'string', description: 'CSS selector for the target element' },
        text: { type: 'string', description: 'Element text to click, or text to type' },
        x: { type: 'number', description: 'Click x coordinate in the viewport' },
        y: { type: 'number', description: 'Click y coordinate in the viewport' },
        deltaY: { type: 'number', description: 'Vertical scroll amount in pixels' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
]

export function assistantTools(pageInteraction: boolean): ToolDefinition[] {
  return [EXPRESS_TOOL, ...NAVIGATION_TOOLS, ...(pageInteraction ? PAGE_TOOLS : [])]
}

export interface ToolOutput {
  label: string
  result: unknown
}

export interface ToolExecutorDeps {
  manager: TabManager
  store: ProfileStore
  /** Snapshot projected for the model; never includes credentials. */
  snapshot: () => BrowserSnapshot
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

async function runBoundedScript(code: string, wc: Electron.WebContents): Promise<string> {
  const timeout = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error('Page script timed out')), 3500)
  })
  const value = await Promise.race([wc.executeJavaScript(code), timeout])
  return typeof value === 'string' ? value : JSON.stringify(value ?? null)
}

/**
 * Dispatches every browser control tool. Page tools use hard-coded scripts with
 * JSON-encoded arguments — model output is never evaluated as JavaScript.
 */
export class BrowserToolExecutor {
  constructor(private readonly deps: ToolExecutorDeps) {}

  async run(name: string, args: unknown): Promise<ToolOutput | null> {
    const input = asObject(args)
    const { manager, store } = this.deps
    const pageAllowed = manager.settings.aiPageInteraction

    switch (name) {
      case 'get_state': {
        const snap = this.deps.snapshot()
        return {
          label: 'Inspected browser',
          result: {
            activeTabId: snap.activeTabId,
            activeOrbitId: snap.activeOrbitId,
            orbits: snap.orbits.map((o) => ({ id: o.id, name: o.name })),
            tabs: snap.tabs.map((t) => ({
              id: t.id,
              orbitId: t.orbitId,
              kind: t.kind,
              title: t.title,
              url: t.url,
            })),
            mode: snap.settings.aiMode,
            pageInteraction: pageAllowed,
          },
        }
      }
      case 'navigate': {
        const target = str(input.input).trim()
        if (!target) throw new Error('A URL or search query is required')
        const newTab = input.newTab === true
        if (newTab) {
          manager.createTab({ activate: true })
        } else if (!manager.activeTabId) {
          manager.createTab({ activate: true })
        }
        const active = manager.activeTab()
        if (!active) throw new Error('No active tab')
        manager.navigate(active.id, target)
        return { label: `Navigated to ${target}`, result: { url: target, tabId: active.id } }
      }
      case 'new_tab': {
        const tab = manager.createTab({
          url: str(input.url) || undefined,
          orbitId: str(input.orbitId) || undefined,
          activate: true,
        })
        return { label: 'Opened new tab', result: tab }
      }
      case 'close_tab': {
        const tabId = str(input.tabId) || manager.activeTabId
        if (!tabId) throw new Error('No tab to close')
        manager.closeTab(tabId)
        return { label: 'Closed tab', result: { closed: tabId } }
      }
      case 'activate_tab': {
        const tabId = str(input.tabId)
        if (!manager.tabs.has(tabId)) throw new Error(`Unknown tab: ${tabId}`)
        manager.activateTab(tabId)
        return { label: 'Switched tab', result: { tabId } }
      }
      case 'switch_orbit': {
        const wanted = str(input.orbitId).trim().toLowerCase()
        const orbit = manager.orbits.find(
          (o) => o.id.toLowerCase() === wanted || o.name.toLowerCase() === wanted,
        )
        if (!orbit) {
          throw new Error(
            `Unknown Orbit "${wanted}". Available: ${manager.orbits.map((o) => o.name).join(', ')}`,
          )
        }
        manager.activateOrbit(orbit.id)
        return {
          label: `Switched to ${orbit.name}`,
          result: { orbitId: orbit.id, name: orbit.name },
        }
      }
      case 'back': {
        const tabId = str(input.tabId) || manager.activeTabId
        if (tabId) manager.back(tabId)
        return { label: 'Went back', result: { tabId } }
      }
      case 'forward': {
        const tabId = str(input.tabId) || manager.activeTabId
        if (tabId) manager.forward(tabId)
        return { label: 'Went forward', result: { tabId } }
      }
      case 'reload': {
        const tabId = str(input.tabId) || manager.activeTabId
        if (tabId) manager.reload(tabId)
        return { label: 'Reloaded tab', result: { tabId } }
      }
      case 'bookmarks': {
        const action = str(input.action, 'list')
        if (action === 'add') {
          const url = str(input.url)
          if (!url) throw new Error('A URL is required to add a bookmark')
          const bookmarked = store.toggleBookmark(url, str(input.title, url))
          return {
            label: bookmarked ? 'Added bookmark' : 'Removed bookmark',
            result: { bookmarked, url },
          }
        }
        if (action === 'remove') {
          const id = num(input.id, -1, 1, 1_000_000_000)
          store.removeBookmark(id)
          return { label: 'Removed bookmark', result: { removed: id } }
        }
        const items = store.listBookmarks(str(input.query))
        return { label: 'Listed bookmarks', result: items.slice(0, 25) }
      }
      case 'history': {
        if (str(input.action) === 'top') {
          return {
            label: 'Listed top sites',
            result: store.topSites(num(input.limit, 8, 1, 24)),
          }
        }
        const found = store.searchHistory(str(input.query), num(input.limit, 20, 1, 50), 0)
        return { label: 'Searched history', result: found.items.slice(0, 25) }
      }
      case 'local_search': {
        const query = str(input.query).trim()
        if (!query) return { label: 'Searched local index', result: [] }
        const folded = query.toLowerCase()
        const combined: Suggestion[] = [
          ...store.listBookmarks().map((b) => ({
            id: `bookmark-${b.id}`,
            kind: 'bookmark' as const,
            title: b.title,
            url: b.url,
            score: 0,
          })),
          ...store.historyForSuggestions(1000).map((h) => ({
            id: `history-${h.id}`,
            kind: 'history' as const,
            title: h.title,
            url: h.url,
            score: 0,
          })),
          ...manager.orderedTabs().map((t) => ({
            id: `tab-${t.id}`,
            kind: 'tab' as const,
            title: t.title,
            url: t.url,
            score: 0,
          })),
        ]
          .filter(
            (entry) =>
              entry.title.toLowerCase().includes(folded) ||
              entry.url.toLowerCase().includes(folded),
          )
          .slice(0, num(input.limit, 15, 1, 50))
        return { label: 'Searched local index', result: combined }
      }
      case 'web_search': {
        const query = str(input.query).trim()
        if (!query) throw new Error('A search query is required')
        const endpoint = process.env.ORBIT_SEARCH_API ?? 'http://127.0.0.1:4174'
        try {
          const url = new URL('/api/search', endpoint)
          url.searchParams.set('q', query)
          url.searchParams.set('limit', String(num(input.limit, 8, 1, 25)))
          const response = await fetch(url, { signal: AbortSignal.timeout(1800) })
          if (!response.ok) throw new Error('Search service unavailable')
          const data = (await response.json()) as {
            results?: Array<{ url: string; title: string; snippet?: string }>
          }
          return {
            label: `Searched web for ${query}`,
            result: (data.results ?? []).slice(0, 10),
          }
        } catch {
          return {
            label: `Web index offline for ${query}`,
            result: { available: false, hint: 'Use navigate with a search query instead.' },
          }
        }
      }
      case 'read_page': {
        if (!pageAllowed) throw new Error('Page interaction is disabled in Settings')
        const wc = this.activeWebContents()
        const maxChars = Math.round(num(input.maxChars, 6000, 500, 12000))
        const script = `(() => {
          const text = (document.body && (document.body.innerText || document.body.textContent)) || '';
          return JSON.stringify({
            title: document.title,
            url: location.href,
            text: text.replace(/\\s+/g, ' ').trim().slice(0, ${maxChars})
          });
        })()`
        const raw = await runBoundedScript(script, wc)
        const parsed = JSON.parse(raw) as { title: string; url: string; text: string }
        return {
          label: `Read ${parsed.title || parsed.url}`,
          result: parsed,
        }
      }
      case 'page_action': {
        if (!pageAllowed) throw new Error('Page interaction is disabled in Settings')
        const wc = this.activeWebContents()
        const action = str(input.action)
        if (action === 'scroll') {
          const deltaY = Math.round(num(input.deltaY, 400, -4000, 4000))
          const script = `(() => {
            window.scrollBy({ top: ${deltaY}, behavior: 'auto' });
            return JSON.stringify({ scrollY: window.scrollY, scrolledBy: ${deltaY} });
          })()`
          return {
            label: `Scrolled ${deltaY >= 0 ? 'down' : 'up'}`,
            result: JSON.parse(await runBoundedScript(script, wc)),
          }
        }
        if (action === 'click') {
          const selector = str(input.selector).slice(0, 256)
          const text = str(input.text).slice(0, 256)
          const hasCoords = typeof input.x === 'number' && typeof input.y === 'number'
          const x = hasCoords ? Math.round(num(input.x, 0, 0, 10000)) : 0
          const y = hasCoords ? Math.round(num(input.y, 0, 0, 10000)) : 0
          const script = `(() => {
            let target = null;
            const selector = ${JSON.stringify(selector)};
            const text = ${JSON.stringify(text)};
            const hasCoords = ${hasCoords ? 'true' : 'false'};
            if (hasCoords) target = document.elementFromPoint(${x}, ${y});
            if (!target && selector) { try { target = document.querySelector(selector); } catch {} }
            if (!target && text) {
              const needle = text.toLowerCase();
              target = Array.from(document.querySelectorAll('a, button, input, [role="button"]'))
                .find((el) => ((el.innerText || el.getAttribute('aria-label') || el.value || '') + '').toLowerCase().includes(needle)) || null;
            }
            if (!target) return JSON.stringify({ clicked: false, reason: 'Element not found' });
            target.scrollIntoView({ block: 'center', inline: 'nearest' });
            target.click();
            return JSON.stringify({
              clicked: true,
              tag: target.tagName,
              label: ((target.innerText || target.getAttribute('aria-label') || target.value || '') + '').slice(0, 120),
              href: target.getAttribute('href') || undefined
            });
          })()`
          return {
            label: 'Clicked page element',
            result: JSON.parse(await runBoundedScript(script, wc)),
          }
        }
        if (action === 'type') {
          const text = str(input.text).slice(0, 2000)
          if (!text) throw new Error('Text is required for typing')
          const selector = str(input.selector).slice(0, 256)
          const script = `(() => {
            const selector = ${JSON.stringify(selector)};
            let target = null;
            if (selector) { try { target = document.querySelector(selector); } catch {} }
            if (!target || !('value' in target)) {
              target = Array.from(document.querySelectorAll('input, textarea, [contenteditable]'))
                .find((el) => {
                  if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
                  const rect = el.getBoundingClientRect();
                  return rect.width > 0 && rect.height > 0;
                }) || null;
            }
            if (!target) return JSON.stringify({ typed: false, reason: 'No editable element' });
            target.focus();
            if ('value' in target) {
              const proto = target.tagName === 'TEXTAREA'
                ? window.HTMLTextAreaElement.prototype
                : window.HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value');
              if (setter && setter.set) setter.set.call(target, ${JSON.stringify(text)});
              else target.value = ${JSON.stringify(text)};
            } else {
              target.textContent = ${JSON.stringify(text)};
            }
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
            return JSON.stringify({ typed: true, tag: target.tagName });
          })()`
          return {
            label: 'Typed into page',
            result: JSON.parse(await runBoundedScript(script, wc)),
          }
        }
        throw new Error(`Unsupported page action: ${action}`)
      }
      default:
        return null
    }
  }

  private activeWebContents(): Electron.WebContents {
    const tab = this.deps.manager.activeTab()
    if (!tab || tab.kind !== 'web') {
      throw new Error('The active tab is not a web page')
    }
    const view = this.deps.manager.getView(tab.id)
    if (!view || view.webContents.isDestroyed()) {
      throw new Error('The active page is not loaded')
    }
    return view.webContents
  }
}

/** Short tool-call label used in the chat transcript. */
export function toolLabel(name: string, args: unknown): string {
  const input = asObject(args)
  if (name === 'express') return 'Expressed a feeling'
  if (name === 'navigate') return `Navigated to ${str(input.input)}`
  if (name === 'switch_orbit') return `Switched to ${str(input.orbitId)}`
  if (name === 'read_page') return 'Read page'
  if (name === 'page_action') {
    const action = str(input.action)
    return action === 'click'
      ? 'Clicked page'
      : action === 'type'
        ? 'Typed into page'
        : 'Scrolled page'
  }
  if (name === 'web_search' || name === 'local_search') return `Searched ${str(input.query)}`
  return name.replace(/_/g, ' ')
}

export function userFacingMessage(message: AiMessage): boolean {
  return message.role === 'user' || message.role === 'assistant' || message.role === 'error'
}
