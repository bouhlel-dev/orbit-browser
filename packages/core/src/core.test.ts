import { describe, expect, it } from 'vitest'
import { foldText, fuzzyScore, buildSuggestions, normalizeInput, monogramOf } from './index'

describe('orbit core (JS fallback)', () => {
  it('folds accents and ranks prefixes', () => {
    expect(foldText('Café')).toBe('cafe')
    expect(fuzzyScore('git', 'GitHub')).toBeGreaterThan(0.8)
  })

  it('normalizes input and exposes helper utilities', () => {
    expect(normalizeInput('example.com', 'orbit://search?q=%s')).toEqual({
      kind: 'url',
      url: 'https://example.com'
    })
    expect(monogramOf('https://github.com')).toBe('G')
  })

  it('keeps the search suggestion first', () => {
    const out = buildSuggestions({
      query: 'git',
      sources: [{ kind: 'history', title: 'GitHub', url: 'https://github.com' }],
      searchUrl: (q) => `orbit://search?q=${encodeURIComponent(q)}`,
      limit: 8,
      now: 1_700_000_100_000
    })
    expect(out[0]?.kind).toBe('search')
    expect(out.some((s) => s.url === 'https://github.com')).toBe(true)
  })
})
