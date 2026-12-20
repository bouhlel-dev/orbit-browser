import { describe, expect, it } from 'vitest'
import { LocalSearchIndex, type SearchIndexStore, type SearchIndexTabs } from './search-index'

function makeIndex(options?: {
  history?: SearchIndexStore['historyForSuggestions'] extends (n: number) => infer R ? R : never
  bookmarks?: Array<{ title: string; url: string }>
  tabs?: Array<{ kind: string; title: string; url: string; faviconUrl?: string }>
}) {
  const store: SearchIndexStore = {
    historyForSuggestions: () =>
      options?.history ?? [
        { title: 'MDN Web Docs', url: 'https://developer.mozilla.org/', visitedAt: Date.now(), visitCount: 5 },
        { title: 'Rust Programming Language', url: 'https://www.rust-lang.org/', visitedAt: Date.now() - 1000, visitCount: 2 },
      ],
    listBookmarks: () => options?.bookmarks ?? [{ title: 'GitHub', url: 'https://github.com/' }],
  }
  const tabs: SearchIndexTabs = {
    orderedTabs: () => options?.tabs ?? [{ kind: 'web', title: 'Example', url: 'https://example.com/' }],
  }
  return new LocalSearchIndex(store, tabs)
}

describe('LocalSearchIndex', () => {
  it('returns ranked local matches for a query', () => {
    const index = makeIndex()
    const results = index.search('mdn')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0]!.url).toContain('developer.mozilla.org')
    expect(results[0]!.kind).toBe('history')
  })

  it('matches bookmarks and tabs', () => {
    const index = makeIndex()
    expect(index.search('github')[0]?.kind).toBe('bookmark')
    expect(index.search('example')[0]?.kind).toBe('tab')
  })

  it('returns empty for blank query', () => {
    const index = makeIndex()
    expect(index.search('   ')).toEqual([])
  })

  it('dedupes same URL across sources and keeps richer metadata', () => {
    const now = Date.now()
    const index = makeIndex({
      history: [{ title: 'Example Domain', url: 'https://example.com/', visitedAt: now, visitCount: 3 }],
      bookmarks: [{ title: 'Example Domain', url: 'https://example.com/' }],
      tabs: [{ kind: 'web', title: 'Example Domain', url: 'https://example.com/', faviconUrl: 'https://example.com/icon.png' }],
    })
    const results = index.search('example')
    expect(results.filter((r) => r.url === 'https://example.com/')).toHaveLength(1)
    expect(results[0]!.faviconUrl).toBe('https://example.com/icon.png')
  })

  it('invalidates cached index', () => {
    let history = [{ title: 'Old', url: 'https://old.example/', visitedAt: Date.now(), visitCount: 1 }]
    const store: SearchIndexStore = {
      historyForSuggestions: () => history,
      listBookmarks: () => [],
    }
    const index = new LocalSearchIndex(store, { orderedTabs: () => [] })
    expect(index.search('old')[0]?.url).toContain('old.example')
    history = [{ title: 'New', url: 'https://new.example/', visitedAt: Date.now(), visitCount: 1 }]
    index.invalidate()
    expect(index.search('new')[0]?.url).toContain('new.example')
  })
})
