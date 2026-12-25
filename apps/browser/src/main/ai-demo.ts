import type { Settings } from '@orbit/shared'
import type { ToolOutput } from './ai-tools'

export interface ToolCall {
  name: string
  args: unknown
}

export interface Pad {
  pleasure: number
  arousal: number
  dominance: number
}

export interface DemoPlan {
  calls: ToolCall[]
  reply: (outputs: ToolOutput[]) => string
}

interface DemoContext {
  settings: Settings
  orbitNames: string[]
}

const FEELING = {
  calm: { pleasure: 0.7, arousal: -1, dominance: 0.4 },
  curious: { pleasure: 1, arousal: 1, dominance: -1 },
  delighted: { pleasure: 1, arousal: 1, dominance: 1 },
  unsure: { pleasure: -0.25, arousal: 0.25, dominance: -0.5 },
  warm: { pleasure: 0.5, arousal: 0, dominance: 0.25 },
} satisfies Record<string, Pad>

const helpText =
  'Offline demo mode is active. Try: "open https://example.com", "search rust", "new tab", "switch to Work", "back", "bookmarks", "history", "read page", "click Sign in", "type hello", or "scroll down". Enable BYOK in Settings for a real model.'

/**
 * Deterministic, offline intent planner. No network calls, no arbitrary code.
 * Every returned tool call is dispatched through the same allowlisted executor
 * as model tool calls.
 */
export function planDemo(rawPrompt: string, ctx: DemoContext): DemoPlan {
  const prompt = rawPrompt.trim().replace(/\s+/g, ' ')
  const lower = prompt.toLowerCase()

  const express: ToolCall = { name: 'express', args: FEELING.curious }
  const simple = (calls: ToolCall[], text: string, feeling: Pad = FEELING.curious): DemoPlan => ({
    calls: [{ name: 'express', args: { ...feeling } }, ...calls],
    reply: () => text,
  })

  if (/^(help|what can you do|\?)$/.test(lower)) {
    return simple([], helpText, FEELING.warm)
  }

  const newTab = lower.match(/^(?:open\s+)?new\s+tab(?:\s+(?:to|with|at|for)\s+(.+))?$/)
  if (newTab) {
    const url = newTab[1]?.trim() || undefined
    return simple(
      [{ name: 'new_tab', args: url ? { url } : {} }],
      url ? `Opened a new tab at ${url}.` : 'Opened a new tab.',
      FEELING.delighted,
    )
  }

  if (/^close\s+(?:the\s+)?tab$/.test(lower)) {
    return simple([{ name: 'close_tab', args: {} }], 'Closed the active tab.', FEELING.calm)
  }

  const orbitMatch = lower.match(
    /^(?:switch\s+(?:to\s+)?|go\s+to\s+)(?:orbit\s+)?(.+?)(?:\s+orbit)?$/,
  )
  if (orbitMatch) {
    const wanted = orbitMatch[1]!.trim()
    const found = ctx.orbitNames.find((name) => name.toLowerCase() === wanted)
    if (found) {
      return simple(
        [{ name: 'switch_orbit', args: { orbitId: found } }],
        `Switched to the ${found} Orbit.`,
        FEELING.delighted,
      )
    }
  }

  if (/^(back|go back)$/.test(lower)) {
    return simple([{ name: 'back', args: {} }], 'Went back.', FEELING.calm)
  }
  if (/^(forward|go forward)$/.test(lower)) {
    return simple([{ name: 'forward', args: {} }], 'Went forward.', FEELING.calm)
  }
  if (/^(reload|refresh)$/.test(lower)) {
    return simple([{ name: 'reload', args: {} }], 'Reloaded the tab.', FEELING.calm)
  }

  if (/^(bookmarks|show bookmarks|list bookmarks)$/.test(lower)) {
    return {
      calls: [
        { name: 'express', args: FEELING.warm },
        { name: 'bookmarks', args: { action: 'list' } },
      ],
      reply: (outputs) => {
        const list = Array.isArray(outputs[1]?.result) ? outputs[1]!.result : []
        if (!list.length) return 'You have no bookmarks yet.'
        return `You have ${list.length} bookmark${list.length === 1 ? '' : 's'}: ${list
          .slice(0, 5)
          .map(
            (entry) =>
              (entry as { title?: string; url?: string }).title || (entry as { url?: string }).url,
          )
          .join(', ')}.`
      },
    }
  }

  if (/^bookmark\s+(this|this page|current page)$/.test(lower)) {
    return {
      calls: [
        { name: 'express', args: FEELING.warm },
        { name: 'get_state', args: {} },
      ],
      reply: (outputs) => {
        const state = outputs[1]?.result as
          | {
              tabs?: Array<{ url: string; title: string; id: string }>
              activeTabId?: string | null
            }
          | undefined
        const active = state?.tabs?.find((t) => t.id === state.activeTabId)
        return active
          ? `Bookmarking is handled by the star in the omnibox for ${active.title || active.url}.`
          : 'No active page to bookmark.'
      },
    }
  }

  if (/^(history|show history|recent history)$/.test(lower)) {
    return {
      calls: [
        { name: 'express', args: FEELING.calm },
        { name: 'history', args: { action: 'search', query: '', limit: 10 } },
      ],
      reply: (outputs) => {
        const list = (outputs[1]?.result as { items?: Array<{ title: string }> })?.items ?? []
        if (!list.length) return 'No history yet.'
        return `Recent history: ${list
          .slice(0, 5)
          .map((item) => item.title)
          .join(', ')}.`
      },
    }
  }

  const search = lower.match(/^(?:search|find|look up)\s+(?:for\s+)?(.+)$/)
  if (search) {
    const query = search[1]!.trim()
    const template = ctx.settings.searchTemplate
    const searchUrl = template.includes('%s')
      ? template.replace('%s', encodeURIComponent(query))
      : template
    return {
      calls: [
        express,
        { name: 'local_search', args: { query, limit: 8 } },
        { name: 'navigate', args: { input: searchUrl } },
      ],
      reply: (outputs) => {
        const local = Array.isArray(outputs[1]?.result) ? outputs[1]!.result.length : 0
        return `Searched Orbit for “${query}” (${local} local match${local === 1 ? '' : 'es'}).`
      },
    }
  }

  const navigate = lower.match(/^(?:open|go to|visit|navigate to|load)\s+(.+)$/)
  if (navigate) {
    const input = navigate[1]!.trim().replace(/^["']|["']$/g, '')
    return simple([{ name: 'navigate', args: { input } }], `Opening ${input}.`, FEELING.delighted)
  }

  if (
    /^(?:(?:read|summarize|summarise)(?:\s+(?:this|the))?\s+page|what(?:'s| is| are)?\s+(?:on|in)\s+(?:this|the)\s+page)$/.test(
      lower,
    )
  ) {
    if (!ctx.settings.aiPageInteraction) {
      return simple(
        [],
        'Page reading is disabled. Enable page interaction in Settings to let me read pages.',
        FEELING.unsure,
      )
    }
    return {
      calls: [
        { name: 'express', args: FEELING.curious },
        { name: 'read_page', args: { maxChars: 4000 } },
      ],
      reply: (outputs) => {
        const page = outputs[1]?.result as
          { title?: string; url?: string; text?: string } | undefined
        if (!page) return 'I could not read this page.'
        const excerpt = (page.text ?? '').slice(0, 420)
        return `“${page.title || page.url}” — ${excerpt || 'No visible text.'}`
      },
    }
  }

  const click = prompt.match(/^click\s+(.+)$/i)
  if (click) {
    if (!ctx.settings.aiPageInteraction) {
      return simple(
        [],
        'Page clicks are disabled. Enable page interaction in Settings.',
        FEELING.unsure,
      )
    }
    const target = click[1]!.trim()
    const isSelector = /^[.#\[][\w\-#.[\]="':\s]+$/.test(target)
    return {
      calls: [
        express,
        {
          name: 'page_action',
          args: isSelector
            ? { action: 'click', selector: target }
            : { action: 'click', text: target },
        },
      ],
      reply: (outputs) => {
        const result = outputs[1]?.result as { clicked?: boolean; label?: string; reason?: string }
        return result?.clicked
          ? `Clicked “${result.label || target}”.`
          : `Could not click ${target}: ${result?.reason ?? 'element not found'}.`
      },
    }
  }

  const type = prompt.match(/^type\s+(.+)$/i)
  if (type) {
    if (!ctx.settings.aiPageInteraction) {
      return simple(
        [],
        'Typing into pages is disabled. Enable page interaction in Settings.',
        FEELING.unsure,
      )
    }
    return {
      calls: [
        { name: 'express', args: FEELING.curious },
        { name: 'page_action', args: { action: 'type', text: type[1]!.trim() } },
      ],
      reply: (outputs) => {
        const result = outputs[1]?.result as { typed?: boolean; reason?: string }
        return result?.typed
          ? `Typed “${type[1]!.trim()}”.`
          : `Could not type: ${result?.reason ?? 'no editable field'}.`
      },
    }
  }

  if (/^scroll\s+(down|up)$/.test(lower)) {
    if (!ctx.settings.aiPageInteraction) {
      return simple(
        [],
        'Scrolling pages is disabled. Enable page interaction in Settings.',
        FEELING.unsure,
      )
    }
    const deltaY = lower.includes('up') ? -500 : 500
    return simple(
      [{ name: 'page_action', args: { action: 'scroll', deltaY } }],
      `Scrolled ${deltaY > 0 ? 'down' : 'up'}.`,
      FEELING.calm,
    )
  }

  if (/^(state|status|where am i|what tab(?: is open)?)$/.test(lower)) {
    return {
      calls: [
        { name: 'express', args: FEELING.calm },
        { name: 'get_state', args: {} },
      ],
      reply: (outputs) => {
        const state = outputs[1]?.result as
          | {
              tabs?: Array<{ id: string; title: string; url: string }>
              activeTabId?: string | null
              orbits?: Array<{ name: string }>
            }
          | undefined
        const active = state?.tabs?.find((t) => t.id === state.activeTabId)
        return active
          ? `You are on “${active.title}” (${active.url}) with ${state?.tabs?.length ?? 0} open tab(s) across ${state?.orbits?.length ?? 0} Orbits.`
          : 'No active tab.'
      },
    }
  }

  return simple([], helpText, FEELING.unsure)
}
