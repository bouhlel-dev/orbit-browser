import { describe, expect, it } from 'vitest'
import { createAdblockEngine, DEFAULT_ENABLED_LISTS } from './index'

describe('adblock engine', () => {
  const engine = createAdblockEngine(DEFAULT_ENABLED_LISTS)

  it('blocks known tracker endpoints', () => {
    const result = engine.shouldBlock(
      'https://google-analytics.com/analytics.js',
      'script',
      'https://example.com/',
    )
    expect(result.blocked).toBe(true)
    expect(result.listId).toBe('orbit-privacy')
  })

  it('ignores main documents and keeps first-party requests', () => {
    const result = engine.shouldBlock(
      'https://example.com/index.html',
      'mainFrame',
      'https://example.com/',
    )
    expect(result.blocked).toBe(false)
  })

  it('respects disabled lists', () => {
    const local = createAdblockEngine([])
    expect(
      local.shouldBlock('https://doubleclick.net/ad.js', 'script', 'https://example.com/').blocked,
    ).toBe(false)
    local.setEnabledLists(['orbit-base'])
    expect(
      local.shouldBlock('https://doubleclick.net/ad.js', 'script', 'https://example.com/').blocked,
    ).toBe(true)
  })

  it('returns cosmetic selectors for matching hosts', () => {
    expect(engine.selectorsFor('https://example.com/page')).toContain('.ad-banner')
    expect(engine.selectorsFor('https://other.test/page')).not.toContain('.ad-banner')
  })

  it('honours resource type options', () => {
    expect(
      engine.shouldBlock('https://connect.facebook.net/sdk.js', 'script', 'https://example.org/')
        .blocked,
    ).toBe(true)
    expect(
      engine.shouldBlock('https://connect.facebook.net/pixel.png', 'image', 'https://example.org/')
        .blocked,
    ).toBe(false)
  })

})
