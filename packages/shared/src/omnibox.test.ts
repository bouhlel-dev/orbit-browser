import { describe, expect, it } from 'vitest'
import { buildSuggestions, foldText, fuzzyScore, type SuggestionSource } from './omnibox'

const searchUrl = (q: string) => `orbit://search?q=${encodeURIComponent(q)}`

function sources(): SuggestionSource[] {
  const now = Date.now()
  return [
    {
      kind: 'history',
      title: 'GitHub · Where software is built',
      url: 'https://github.com/',
      visitedAt: now - 60_000,
      visitCount: 24,
    },
    {
      kind: 'history',
      title: 'Café de Flore — Paris',
      url: 'https://cafe-de-flore.example/',
      visitedAt: now - 86_400_000,
      visitCount: 3,
    },
    {
      kind: 'bookmark',
      title: 'MDN Web Docs',
      url: 'https://developer.mozilla.org/',
    },
    {
      kind: 'tab',
      title: '東京の天気',
      url: 'https://weather.example/tokyo',
    },
    {
      kind: 'history',
      title: 'GitHub Gist',
      url: 'https://gist.github.com/',
      visitedAt: now - 5 * 86_400_000,
      visitCount: 1,
    },
  ]
}

describe('fuzzyScore', () => {
  it('folds accents and case', () => {
    expect(fuzzyScore('cafe', 'Café de Flore')).toBeGreaterThan(0.5)
    expect(foldText('Éclipse')).toBe('eclipse')
  })

  it('matches word prefixes and subsequences', () => {
    expect(fuzzyScore('git', 'GitHub')).toBeGreaterThan(fuzzyScore('git', 'GitHub Gist'))
    expect(fuzzyScore('ghb', 'GitHub')).toBeGreaterThan(0)
    expect(fuzzyScore('xyz', 'GitHub')).toBe(0)
  })

  it('matches Japanese titles', () => {
    expect(fuzzyScore('東京', '東京の天気')).toBeGreaterThan(0.8)
  })
})

describe('buildSuggestions', () => {
  it('always offers a search action while typing', () => {
    const result = buildSuggestions({ query: 'git', sources: sources(), searchUrl })
    expect(result[0]?.kind).toBe('search')
    expect(result[0]?.url).toBe('orbit://search?q=git')
    expect(result.some((s) => s.kind === 'history')).toBe(true)
  })

  it('dedupes by url and prefers the strongest source', () => {
    const result = buildSuggestions({
      query: 'github',
      sources: [
        { kind: 'history', title: 'GitHub', url: 'https://github.com/' },
        { kind: 'tab', title: 'GitHub', url: 'https://github.com' },
      ],
      searchUrl,
    })
    expect(result.filter((s) => s.url.startsWith('https://github.com'))).toHaveLength(1)
    expect(result.find((s) => s.url.startsWith('https://github.com'))?.kind).toBe('tab')
  })

  it('returns recent history for empty queries, without a search row', () => {
    const result = buildSuggestions({ query: '', sources: sources(), searchUrl, limit: 8 })
    expect(result.length).toBeGreaterThan(0)
    expect(result.every((s) => s.kind === 'history')).toBe(true)
    expect(result[0]?.url).toContain('github.com')
  })

  it('respects the limit and keeps search in the list', () => {
    const result = buildSuggestions({ query: 'g', sources: sources(), searchUrl, limit: 3 })
    expect(result).toHaveLength(3)
    expect(result[0]?.kind).toBe('search')
  })

  it('ranks local matches for 5k history rows efficiently', () => {
    const now = Date.now()
    const many: SuggestionSource[] = Array.from({ length: 5000 }, (_, i) => ({
      kind: 'history',
      title: `Document ${i} about orbital mechanics`,
      url: `https://site${i}.example/page`,
      visitedAt: now - i * 60_000,
      visitCount: i % 12,
    }))
    let best = Number.POSITIVE_INFINITY
    let result = buildSuggestions({ query: 'orbital mechanics', sources: many, searchUrl })
    for (let run = 0; run < 3; run++) {
      const started = performance.now()
      result = buildSuggestions({ query: 'orbital mechanics', sources: many, searchUrl })
      best = Math.min(best, performance.now() - started)
    }
    expect(result.length).toBeGreaterThan(1)
    // CI runners are slower/noisier than local machines; keep this as a regression guard,
    // not a flaky hard 50ms assertion.
    expect(best).toBeLessThan(250)
  })
})
