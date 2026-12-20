import { loadNative } from './native'

export type SuggestionKind = 'history' | 'bookmark' | 'tab' | 'search' | 'url'

export interface Suggestion {
  id: string
  kind: SuggestionKind
  title: string
  url: string
  subtitle?: string
  faviconUrl?: string
  score: number
}


export interface SuggestionSource {
  kind: 'history' | 'bookmark' | 'tab'
  title: string
  url: string
  /** Last visit, epoch ms (history only). */
  visitedAt?: number
  visitCount?: number
  faviconUrl?: string
  id?: string
}

export interface SuggestRequest {
  query: string
  sources: SuggestionSource[]
  searchUrl: (query: string) => string
  searchLabel?: (query: string) => string
  limit?: number
  now?: number
}

const DAY = 86_400_000

export function foldText(value: string): string {
  const native = loadNative()
  if (native) return native.foldTextJs(value)
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function subsequenceScore(needle: string, haystack: string): number {
  if (!needle) return 0
  let index = 0
  let gaps = 0
  let lastMatch = -1
  for (let i = 0; i < haystack.length && index < needle.length; i++) {
    if (haystack[i] === needle[index]) {
      if (lastMatch >= 0) gaps += i - lastMatch - 1
      lastMatch = i
      index++
    }
  }
  if (index < needle.length) return 0
  const density = needle.length / (needle.length + gaps)
  return 0.42 + 0.22 * density
}

/**
 * Score how well `query` matches a piece of text. Accent-insensitive so
 * `cafe` finds `cafǸ` and full-width input still matches Latin titles.
 */
export function fuzzyScore(query: string, text: string): number {
  const native = loadNative()
  if (native) return native.fuzzyScoreJs(query, text)
  return scoreFolded(foldText(query), text)
}

/** Same as {@link fuzzyScore} when the query is already folded. */
function scoreFolded(q: string, text: string): number {
  const t = foldTextJsOnly(text)
  if (!q || !t) return 0
  if (t === q) return 1
  if (t.startsWith(q)) return 0.9 + 0.1 * (q.length / t.length)
  if (t.split(/[\s\-_/.:]+/).some((token) => token.startsWith(q))) return 0.84
  const index = t.indexOf(q)
  if (index >= 0) return 0.62 + 0.18 * (q.length / t.length)
  return subsequenceScore(q, t)
}

function foldTextJsOnly(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function cheapHost(url: string): string {
  const schemeAt = url.indexOf('://')
  const rest = schemeAt >= 0 ? url.slice(schemeAt + 3) : url
  const end = rest.search(/[/?#]/)
  const authority = end >= 0 ? rest.slice(0, end) : rest
  const at = authority.lastIndexOf('@')
  return at >= 0 ? authority.slice(at + 1) : authority
}

function sourceScore(foldedQuery: string, source: SuggestionSource, now: number): number {
  if (!foldedQuery) return 0
  const host = cheapHost(source.url)
  const title = scoreFolded(foldedQuery, source.title)
  const hostScore = scoreFolded(foldedQuery, host)
  const url = scoreFolded(foldedQuery, source.url) * 0.72
  let score = Math.max(title, hostScore * 0.94, url)

  if (source.kind === 'history') {
    const age = source.visitedAt ? now - source.visitedAt : Number.MAX_SAFE_INTEGER
    const recency = Math.exp(-Math.max(age, 0) / (3 * DAY))
    const frequency = Math.min(1, Math.log1p(source.visitCount ?? 1) / 4)
    score += 0.1 * recency + 0.05 * frequency
  } else if (source.kind === 'tab') {
    score += 0.06
  } else {
    score += 0.02
  }
  if (score > 0.15) score += 0.04
  return score
}

function dedupeKey(url: string): string {
  const hashAt = url.indexOf('#')
  const withoutHash = hashAt >= 0 ? url.slice(0, hashAt) : url
  const schemeAt = withoutHash.indexOf('://')
  const rest = schemeAt >= 0 ? withoutHash.slice(schemeAt + 3) : withoutHash
  const slashAt = rest.indexOf('/')
  const authority = (slashAt >= 0 ? rest.slice(0, slashAt) : rest).toLowerCase()
  const path = slashAt >= 0 ? rest.slice(slashAt) : ''
  return `${authority}${path.replace(/\/+$/, '')}`.toLowerCase()
}

const KIND_RANK: Record<SuggestionSource['kind'], number> = {
  tab: 3,
  bookmark: 2,
  history: 1
}

/**
 * Merge history, bookmarks and open tabs into one ranked list. Pure and
 * allocation-light: 5k sources rank in a few milliseconds.
 */
export function buildSuggestions({
  query,
  sources,
  searchUrl,
  searchLabel,
  limit = 8,
  now = Date.now()
}: SuggestRequest): Suggestion[] {
  const native = loadNative()
  if (native) {
    const out = native.buildSuggestionsJs(
      query,
      sources.map((s) => ({
        kind: s.kind,
        title: s.title,
        url: s.url,
        visitedAt: s.visitedAt ?? null,
        visitCount: s.visitCount ?? null,
        faviconUrl: s.faviconUrl ?? null,
        id: s.id ?? null
      })),
      // native uses template form; adapt by building a template from searchUrl
      searchUrl('__ORBIT_QUERY__').replace(encodeURIComponent('__ORBIT_QUERY__'), '%s'),
      limit,
      now
    )
    // Preserve custom search label behavior from JS layer
    return out.map((s) => {
      if (s.kind === 'search' && searchLabel) {
        return { ...s, kind: s.kind as SuggestionKind, title: searchLabel(query.trim()), subtitle: s.subtitle ?? undefined, faviconUrl: s.faviconUrl ?? undefined }
      }
      return { ...s, kind: s.kind as SuggestionKind, subtitle: s.subtitle ?? undefined, faviconUrl: s.faviconUrl ?? undefined }
    })
  }

  const trimmed = query.trim()
  const foldedQuery = trimmed ? foldTextJsOnly(trimmed) : ''
  const best = new Map<string, Suggestion>()

  for (const source of sources) {
    let score: number
    if (trimmed) {
      score = sourceScore(foldedQuery, source, now)
      if (score <= 0.15) continue
    } else {
      // Empty query: show what the user touched most recently.
      if (source.kind !== 'history') continue
      const age = source.visitedAt ? now - source.visitedAt : Infinity
      score = Math.exp(-Math.max(age, 0) / (7 * DAY)) + Math.min(0.3, (source.visitCount ?? 1) / 40)
      if (age > 30 * DAY) continue
    }

    const key = dedupeKey(source.url)
    const existing = best.get(key)
    if (existing) {
      if (score > existing.score) {
        best.set(key, {
          id: source.id ?? source.url,
          kind: source.kind,
          title: source.title || existing.title,
          url: source.url,
          subtitle: cheapHost(source.url),
          faviconUrl: source.faviconUrl ?? existing.faviconUrl,
          score
        })
      }
      continue
    }
    best.set(key, {
      id: source.id ?? source.url,
      kind: source.kind,
      title: source.title || source.url,
      url: source.url,
      subtitle: cheapHost(source.url),
      faviconUrl: source.faviconUrl,
      score
    })
  }

  const ranked = [...best.values()].sort(
    (a, b) =>
      b.score - a.score ||
      KIND_RANK[b.kind as SuggestionSource['kind']] - KIND_RANK[a.kind as SuggestionSource['kind']]
  )

  if (!trimmed) return ranked.slice(0, Math.min(limit, 6))

  const results = ranked.slice(0, Math.max(0, limit - 1))
  const searchSuggestion: Suggestion = {
    id: 'orbit-search',
    kind: 'search',
    title: searchLabel ? searchLabel(trimmed) : trimmed,
    url: searchUrl(trimmed),
    score: 0
  }
  return [searchSuggestion, ...results]
}
