import { foldText, fuzzyScore, type Suggestion } from '@orbit/shared'

export interface SearchIndexStore {
  historyForSuggestions(limit: number): Array<{
    title: string
    url: string
    visitedAt: number
    visitCount?: number
  }>
  listBookmarks(): Array<{ title: string; url: string }>
}

export interface SearchIndexTabs {
  orderedTabs(): Array<{ kind: string; title: string; url: string; faviconUrl?: string }>
}

interface IndexedDoc {
  key: string
  kind: 'history' | 'bookmark' | 'tab'
  title: string
  url: string
  faviconUrl?: string
  visitedAt?: number
  visitCount?: number
  tokens: string[]
}

function cheapHost(url: string): string {
  const schemeAt = url.indexOf('://')
  const rest = schemeAt >= 0 ? url.slice(schemeAt + 3) : url
  const end = rest.search(/[/?#]/)
  const authority = end >= 0 ? rest.slice(0, end) : rest
  const at = authority.lastIndexOf('@')
  return at >= 0 ? authority.slice(at + 1) : authority
}

function tokenize(text: string): string[] {
  const folded = foldText(text)
  const out = folded
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 2)
  return [...new Set(out)]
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

function scoreDoc(doc: IndexedDoc, query: string, foldedQuery: string, now: number): number {
  const title = fuzzyScore(query, doc.title)
  const host = fuzzyScore(query, cheapHost(doc.url))
  const urlScore = fuzzyScore(query, doc.url) * 0.72
  let score = Math.max(title, host * 0.94, urlScore)

  // Prefix token boost from the local index.
  if (score <= 0) {
    const tokens = foldedQuery.split(/\s+/).filter(Boolean)
    if (tokens.length > 0 && tokens.every((t) => doc.tokens.some((dt) => dt.startsWith(t) || dt.includes(t)))) {
      score = 0.35
    }
  }

  if (score <= 0) return 0

  if (doc.kind === 'history') {
    const age = doc.visitedAt ? now - doc.visitedAt : Number.MAX_SAFE_INTEGER
    const recency = Math.exp(-Math.max(age, 0) / (7 * 86_400_000))
    const frequency = Math.min(1, Math.log1p(doc.visitCount ?? 1) / 4)
    score += 0.1 * recency + 0.05 * frequency
  } else if (doc.kind === 'bookmark') {
    score += 0.08
  } else {
    score += 0.06
  }
  return score
}

/** Small in-memory local index over history, bookmarks and open tabs. */
export class LocalSearchIndex {
  private docs: IndexedDoc[] = []
  private builtAt = 0
  private readonly ttlMs = 1500

  constructor(
    private readonly store: SearchIndexStore,
    private readonly manager: SearchIndexTabs,
  ) {}

  private rebuild(): void {
    const now = Date.now()
    if (now - this.builtAt < this.ttlMs && this.docs.length > 0) return

    const map = new Map<string, IndexedDoc>()
    const kindRank: Record<IndexedDoc['kind'], number> = { tab: 3, bookmark: 2, history: 1 }
    const upsert = (doc: Omit<IndexedDoc, 'tokens' | 'key'>) => {
      const key = dedupeKey(doc.url)
      const existing = map.get(key)
      const tokens = tokenize(`${doc.title} ${cheapHost(doc.url)} ${doc.url}`)
      if (!existing) {
        map.set(key, { ...doc, key, tokens })
        return
      }
      // Prefer richer metadata and stronger source kind.
      if ((doc.visitCount ?? 0) > (existing.visitCount ?? 0)) existing.visitCount = doc.visitCount
      if ((doc.visitedAt ?? 0) > (existing.visitedAt ?? 0)) existing.visitedAt = doc.visitedAt
      if (!existing.title && doc.title) existing.title = doc.title
      if (!existing.faviconUrl && doc.faviconUrl) existing.faviconUrl = doc.faviconUrl
      if (kindRank[doc.kind] > kindRank[existing.kind]) existing.kind = doc.kind
    }

    for (const entry of this.store.historyForSuggestions(3000)) {
      upsert({
        kind: 'history',
        title: entry.title || entry.url,
        url: entry.url,
        visitedAt: entry.visitedAt,
        visitCount: entry.visitCount ?? 1,
      })
    }
    for (const bookmark of this.store.listBookmarks()) {
      upsert({
        kind: 'bookmark',
        title: bookmark.title || bookmark.url,
        url: bookmark.url,
      })
    }
    for (const tab of this.manager.orderedTabs()) {
      if (tab.kind !== 'web') continue
      upsert({
        kind: 'tab',
        title: tab.title || tab.url,
        url: tab.url,
        faviconUrl: tab.faviconUrl,
      })
    }

    this.docs = [...map.values()]
    this.builtAt = now
  }

  search(query: string, limit = 20): Suggestion[] {
    const trimmed = query.trim()
    if (!trimmed) return []
    this.rebuild()
    const foldedQuery = foldText(trimmed)
    const now = Date.now()

    const ranked: Suggestion[] = []
    for (const doc of this.docs) {
      const score = scoreDoc(doc, trimmed, foldedQuery, now)
      if (score <= 0.15) continue
      ranked.push({
        id: doc.key,
        kind: doc.kind,
        title: doc.title || doc.url,
        url: doc.url,
        subtitle: cheapHost(doc.url),
        faviconUrl: doc.faviconUrl,
        score,
      })
    }

    ranked.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    return ranked.slice(0, limit)
  }

  invalidate(): void {
    this.builtAt = 0
    this.docs = []
  }

  size(): number {
    this.rebuild()
    return this.docs.length
  }
}
