import { loadNative } from './native'

export const INTERNAL_PAGES = ['home', 'history', 'bookmarks', 'settings', 'search'] as const
export type InternalPage = (typeof INTERNAL_PAGES)[number]

export interface ParsedInternalUrl {
  page: InternalPage
  query: URLSearchParams
  raw: string
}

const INTERNAL_SCHEME = 'orbit:'

export function isInternalUrl(url: string): boolean {
  return url.startsWith(INTERNAL_SCHEME)
}

export function parseInternalUrl(url: string): ParsedInternalUrl | null {
  if (!isInternalUrl(url)) return null
  const stripped = url.slice(INTERNAL_SCHEME.length).replace(/^\/+/, '')
  const [pageRaw = '', queryRaw = ''] = stripped.split('?')
  const page = pageRaw.replace(/\/+$/, '') as InternalPage
  if (!INTERNAL_PAGES.includes(page)) return null
  return { page, query: new URLSearchParams(queryRaw), raw: url }
}

export function internalUrl(page: InternalPage, params?: Record<string, string>): string {
  const query = params ? `?${new URLSearchParams(params).toString()}` : ''
  return `${INTERNAL_SCHEME}//${page}${query}`
}

export const HOME_URL = internalUrl('home')
export const HISTORY_URL = internalUrl('history')
export const BOOKMARKS_URL = internalUrl('bookmarks')
export const SETTINGS_URL = internalUrl('settings')

export interface ParsedInput {
  kind: 'url' | 'search' | 'internal'
  url: string
  /** Present when the user typed a bare query. */
  query?: string
}

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/
const DOMAINISH_RE = /^(localhost(?::\d+)?(?:\/.*)?|([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?::\d+)?(?:[/?#].*)?)$/
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d+)?(?:\/.*)?$/

export function normalizeInput(
  rawInput: string,
  searchTemplate: string,
  options?: { allowFile?: boolean }
): ParsedInput {
  const input = rawInput.trim()
  if (!input) return searchFor('', searchTemplate)

  const native = loadNative()
  if (native) {
    const out = native.normalizeInputJs(input, searchTemplate, options?.allowFile ?? false)
    return {
      kind: (out.kind as ParsedInput['kind']) ?? 'search',
      url: out.url,
      query: out.query ?? undefined
    }
  }

  if (isInternalUrl(input)) return { kind: 'internal', url: input }

  if (IPV4_RE.test(input) || /^localhost(?::\d+)?(\/.*)?$/i.test(input)) {
    return { kind: 'url', url: `http://${input}` }
  }

  if (SCHEME_RE.test(input)) {
    const scheme = (input.split(':', 1)[0] ?? '').toLowerCase()
    const allowed = scheme === 'http' || scheme === 'https' || (options?.allowFile && scheme === 'file')
    if (allowed) return { kind: 'url', url: input }
    return searchFor(input, searchTemplate)
  }

  if (input.includes(' ')) return searchFor(input, searchTemplate)

  if (DOMAINISH_RE.test(input)) {
    return { kind: 'url', url: `https://${input}` }
  }

  return searchFor(input, searchTemplate)
}


function searchFor(query: string, template: string): ParsedInput {
  const encoded = encodeURIComponent(query)
  const url = template.includes('%s') ? template.replace('%s', encoded) : `${template}${encoded}`
  return { kind: 'search', url, query }
}

export function prettyUrl(url: string): string {
  if (isInternalUrl(url)) {
    const parsed = parseInternalUrl(url)
    return parsed ? `orbit://${parsed.page}` : url
  }
  try {
    const u = new URL(url)
    const host = u.host
    const path = u.pathname === '/' && !u.search && !u.hash ? '' : `${u.pathname}${u.search}${u.hash}`
    return `${host}${path}`
  } catch {
    return url
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

export function isWebUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://')
}

export function originOf(url: string): string {
  if (!isWebUrl(url)) return ''
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

export function monogramOf(url: string): string {
  const host = hostOf(url)
  const source = host || url
  const cleaned = source.replace(/^www\./i, '').replace(/[^a-zA-Z0-9]/g, '')
  const letter = cleaned[0]
  return (letter ?? '•').toUpperCase()
}

