import { describe, expect, it } from 'vitest'
import { makeSnippet, score } from './index'

describe('search ranking/snippets', () => {
  it('prefers title/phrase matches and includes freshness', () => {
    const now = Date.now()
    const strong = score('typescript docs', {
      title: 'TypeScript Docs',
      url: 'https://example.com/typescript',
      snippet: 'TypeScript documentation',
      content: 'TypeScript docs and guides',
      crawledAt: now,
    })
    const weak = score('typescript docs', {
      title: 'Random page',
      url: 'https://example.com/random',
      snippet: 'nothing here',
      content: 'typescript appears once',
      crawledAt: now - 1000 * 60 * 60 * 24 * 120,
    })
    expect(strong).toBeGreaterThan(weak)
  })

  it('extracts snippet around query', () => {
    const snippet = makeSnippet('Orbit is a calm local-first browser. It supports search indexing and crawling.', 'search', 'fallback')
    expect(snippet.toLowerCase()).toContain('search')
    expect(snippet).not.toBe('fallback')
  })
})
