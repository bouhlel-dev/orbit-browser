import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AI_PROVIDER_PRESETS,
  defaultSettings,
  resolveChatCompletionsUrl,
  type BrowserSnapshot,
  type Settings,
} from '@orbit/shared'
import { chatCompletion } from './ai'
import { planDemo } from './ai-demo'
import { AiSecretStore } from './ai-secrets'
import { assistantTools, BrowserToolExecutor, toolLabel } from './ai-tools'
import type { ProfileStore } from './storage'
import type { TabManager } from './tabs'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function makeSnapshot(settings: Settings): BrowserSnapshot {
  return {
    tabs: [
      {
        id: 'tab-1',
        orbitId: 'orbit-1',
        kind: 'web',
        title: 'Example',
        url: 'https://example.com/',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        pinned: false,
      },
    ],
    activeTabId: 'tab-1',
    activeOrbitId: 'orbit-1',
    orbits: [{ id: 'orbit-1', name: 'Work', accentId: 'ember', seed: 's', position: 0 }],
    settings,
    maximized: false,
    platform: 'win32',
    shieldBlocked: 0,
  }
}

function makeDeps(overrides: Partial<Settings> = {}) {
  const settings: Settings = { ...defaultSettings, ...overrides }
  const snapshot = makeSnapshot(settings)
  const calls: Array<{ method: string; args: unknown[] }> = []
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args })

  const manager = {
    settings,
    tabs: new Map([['tab-1', snapshot.tabs[0]!]]),
    orbits: snapshot.orbits,
    activeTabId: 'tab-1',
    activeTab: () => snapshot.tabs[0]!,
    orderedTabs: () => snapshot.tabs,
    snapshot: () => snapshot,
    createTab: vi.fn((options) => {
      record('createTab', options)
      return snapshot.tabs[0]
    }),
    closeTab: vi.fn((tabId) => record('closeTab', tabId)),
    activateTab: vi.fn((tabId) => record('activateTab', tabId)),
    activateOrbit: vi.fn((orbitId) => record('activateOrbit', orbitId)),
    navigate: vi.fn((tabId, input) => record('navigate', tabId, input)),
    back: vi.fn((tabId) => record('back', tabId)),
    forward: vi.fn((tabId) => record('forward', tabId)),
    reload: vi.fn((tabId) => record('reload', tabId)),
    getView: vi.fn(() => undefined),
  }

  const store = {
    listBookmarks: vi.fn(() => []),
    toggleBookmark: vi.fn(() => true),
    removeBookmark: vi.fn(),
    searchHistory: vi.fn(() => ({ items: [], total: 0 })),
    topSites: vi.fn(() => []),
    historyForSuggestions: vi.fn(() => []),
  }

  return {
    settings,
    snapshot,
    calls,
    manager: manager as unknown as TabManager,
    store: store as unknown as ProfileStore,
    executor: new BrowserToolExecutor({
      manager: manager as unknown as TabManager,
      store: store as unknown as ProfileStore,
      snapshot: () => snapshot,
    }),
  }
}

describe('AI provider presets and URLs', () => {
  it('includes Gemini and resolves OpenAI-compatible Chat Completions URLs', () => {
    expect(AI_PROVIDER_PRESETS.gemini.endpoint).toContain('generativelanguage.googleapis.com')
    expect(resolveChatCompletionsUrl(AI_PROVIDER_PRESETS.gemini.endpoint)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    )
    expect(resolveChatCompletionsUrl('http://127.0.0.1:11434/v1/')).toBe(
      'http://127.0.0.1:11434/v1/chat/completions',
    )
    expect(resolveChatCompletionsUrl('https://x.test/v1/chat/completions')).toBe(
      'https://x.test/v1/chat/completions',
    )
    expect(() => resolveChatCompletionsUrl('')).toThrow(/endpoint/i)
  })

  it('sends tools and the bearer key to a Chat Completions endpoint', async () => {
    const seen: { auth?: string; body: { model: string; tools: unknown[] } } = {
      body: { model: '', tools: [] },
    }
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        Object.assign(seen, { auth: req.headers.authorization, body: JSON.parse(body) })
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            choices: [{ message: { content: 'Ready.' } }],
          }),
        )
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const port = (server.address() as { port: number }).port
      const result = await chatCompletion({
        url: `http://127.0.0.1:${port}/chat/completions`,
        apiKey: 'test-secret-key',
        model: AI_PROVIDER_PRESETS.gemini.model,
        messages: [{ role: 'user', content: 'hello' }],
        tools: assistantTools(true),
        signal: new AbortController().signal,
      })
      expect(result.content).toBe('Ready.')
      expect(seen.auth).toBe('Bearer test-secret-key')
      expect(seen.body.model).toBe('gemini-2.5-flash')
      expect(seen.body.tools.length).toBeGreaterThan(10)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('offline demo planner', () => {
  const settings = defaultSettings

  it('plans deterministic navigation and search intents', () => {
    const nav = planDemo('open https://example.com', { settings, orbitNames: ['Work'] })
    expect(nav.calls).toEqual([
      { name: 'express', args: expect.objectContaining({ pleasure: 1 }) },
      { name: 'navigate', args: { input: 'https://example.com' } },
    ])
    expect(nav.reply([])).toContain('https://example.com')

    const search = planDemo('search rust', { settings, orbitNames: ['Work'] })
    expect(search.calls.map((call) => call.name)).toEqual(['express', 'local_search', 'navigate'])

    const orbit = planDemo('switch to Work', { settings, orbitNames: ['Work'] })
    expect(orbit.calls).toContainEqual({
      name: 'switch_orbit',
      args: { orbitId: 'Work' },
    })
  })

  it('respects the page-interaction toggle in demo mode', () => {
    const blocked = planDemo('click Sign in', {
      settings: { ...settings, aiPageInteraction: false },
      orbitNames: ['Work'],
    })
    expect(blocked.calls.map((call) => call.name)).toEqual(['express'])
    expect(blocked.reply([])).toMatch(/disabled/i)

    const allowed = planDemo('click Sign in', {
      settings: { ...settings, aiPageInteraction: true },
      orbitNames: ['Work'],
    })
    expect(allowed.calls).toContainEqual({
      name: 'page_action',
      args: { action: 'click', text: 'Sign in' },
    })
  })
})

describe('BrowserToolExecutor', () => {
  it('never exposes the API key in browser state', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orbit-ai-'))
    tempDirs.push(dir)
    const secrets = new AiSecretStore(join(dir, 'orbit-ai-key'))
    secrets.set('super-secret-gemini-key')

    const deps = makeDeps()
    const state = await deps.executor.run('get_state', {})
    expect(JSON.stringify(state)).not.toContain('super-secret-gemini-key')
    expect(JSON.stringify(deps.snapshot)).not.toContain('super-secret-gemini-key')
    expect(secrets.get()).toBe('super-secret-gemini-key')
    expect(secrets.status()).toEqual({ available: true, encrypted: false })
    secrets.clear()
    expect(secrets.get()).toBeNull()
    expect(secrets.status()).toEqual({ available: false, encrypted: false })
  })

  it('blocks page tools when page interaction is disabled', async () => {
    const deps = makeDeps({ aiPageInteraction: false })
    expect(assistantTools(false).map((tool) => tool.name)).not.toContain('read_page')
    expect(assistantTools(false).map((tool) => tool.name)).not.toContain('page_action')
    await expect(deps.executor.run('read_page', {})).rejects.toThrow(/disabled/i)
    await expect(
      deps.executor.run('page_action', { action: 'scroll', deltaY: 100 }),
    ).rejects.toThrow(/disabled/i)
  })

  it('dispatches navigation and tab tools through the manager', async () => {
    const deps = makeDeps()
    await deps.executor.run('navigate', { input: 'https://orbit.test' })
    expect(deps.calls).toContainEqual({
      method: 'navigate',
      args: ['tab-1', 'https://orbit.test'],
    })
    await deps.executor.run('switch_orbit', { orbitId: 'Work' })
    expect(deps.calls).toContainEqual({ method: 'activateOrbit', args: ['orbit-1'] })
    expect(toolLabel('navigate', { input: 'https://orbit.test' })).toBe(
      'Navigated to https://orbit.test',
    )
  })
})
