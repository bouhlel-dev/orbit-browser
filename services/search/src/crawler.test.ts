import { describe, expect, it } from 'vitest'
import { extractSitemapLocs, normalizeUrl, parseRobots, pathAllowed, stripHtml } from './crawler'

describe('normalizeUrl', () => {
  it('normalizes host, default ports, fragments, and tracking params', () => {
    expect(normalizeUrl('HTTPS://EXAMPLE.com:443/path/?utm_source=x&b=2&a=1#frag')).toBe(
      'https://example.com/path?a=1&b=2',
    )
  })

  it('rejects non-http schemes', () => {
    expect(normalizeUrl('file:///etc/passwd')).toBeNull()
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
  })
})

describe('robots', () => {
  it('applies longest-match allow/disallow with wildcards', () => {
    const rules = parseRobots(`
User-agent: *
Disallow: /docs
Allow: /docs/public
Disallow: /*.pdf$
Sitemap: https://example.com/sitemap.xml
`)
    expect(pathAllowed(rules, '/docs/private')).toBe(false)
    expect(pathAllowed(rules, '/docs/public/page')).toBe(true)
    expect(pathAllowed(rules, '/file.pdf')).toBe(false)
    expect(pathAllowed(rules, '/file.pdf?x=1')).toBe(true)
    expect(rules.sitemaps).toContain('https://example.com/sitemap.xml')
  })

  it('reads crawl-delay for matching agent', () => {
    const rules = parseRobots(`
User-agent: OrbitSearchBot
Crawl-delay: 2
Disallow: /private
`)
    expect(rules.crawlDelayMs).toBe(2000)
    expect(pathAllowed(rules, '/private/x')).toBe(false)
  })
})

describe('stripHtml', () => {
  it('extracts title, snippet, text, and links', () => {
    const html = `<!doctype html><html><head><title>Hello</title><meta name="description" content="Desc"></head><body><a href="/next">next</a><p>Body text</p></body></html>`
    const out = stripHtml(html)
    expect(out.title).toBe('Hello')
    expect(out.snippet).toBe('Desc')
    expect(out.text).toContain('Body text')
    expect(out.links).toContain('/next')
  })
})

describe('extractSitemapLocs', () => {
  it('extracts and decodes loc URLs', () => {
    const xml = `<?xml version="1.0"?><urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc></url><url><loc> https://example.com/b </loc></url></urlset>`
    expect(extractSitemapLocs(xml)).toEqual(['https://example.com/a?x=1&y=2', 'https://example.com/b'])
  })
})
