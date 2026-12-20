import { describe, expect, it } from 'vitest'
import { normalizeInput, prettyUrl, parseInternalUrl } from './url'

const ORBIT = 'orbit://search?q=%s'

describe('normalizeInput', () => {
  it('treats bare words as searches', () => {
    expect(normalizeInput('orbit browser', ORBIT)).toMatchObject({
      kind: 'search',
      query: 'orbit browser',
      url: 'orbit://search?q=orbit%20browser',
    })
  })

  it('navigates domains, adding https', () => {
    expect(normalizeInput('example.com', ORBIT)).toEqual({
      kind: 'url',
      url: 'https://example.com',
    })
    expect(normalizeInput('news.ycombinator.com/item?id=1', ORBIT).url).toBe(
      'https://news.ycombinator.com/item?id=1',
    )
  })

  it('keeps explicit http(s) and internal urls', () => {
    expect(normalizeInput('http://localhost:3000', ORBIT).url).toBe('http://localhost:3000')
    expect(normalizeInput('localhost:5173', ORBIT).url).toBe('http://localhost:5173')
    expect(normalizeInput('orbit://history', ORBIT)).toEqual({
      kind: 'internal',
      url: 'orbit://history',
    })
  })

  it('rejects script and data schemes', () => {
    expect(normalizeInput('javascript:alert(1)', ORBIT).kind).toBe('search')
    expect(normalizeInput('data:text/html,<b>x</b>', ORBIT).kind).toBe('search')
  })

  it('uses localhost http but public ip https? no, http', () => {
    expect(normalizeInput('192.168.1.10:8080', ORBIT).url).toBe('http://192.168.1.10:8080')
  })

  it('encodes queries and supports custom templates', () => {
    expect(normalizeInput('café crème', 'https://duckduckgo.com/?q=%s').url).toBe(
      'https://duckduckgo.com/?q=caf%C3%A9%20cr%C3%A8me',
    )
  })

  it('treats whitespace as empty search', () => {
    expect(normalizeInput('   ', ORBIT).kind).toBe('search')
  })
})

describe('prettyUrl', () => {
  it('drops scheme and trailing slash', () => {
    expect(prettyUrl('https://example.com/')).toBe('example.com')
    expect(prettyUrl('https://example.com/a/b?c=1')).toBe('example.com/a/b?c=1')
  })

  it('shows internal urls compactly', () => {
    expect(prettyUrl('orbit://home')).toBe('orbit://home')
  })
})

describe('parseInternalUrl', () => {
  it('parses pages and query', () => {
    const parsed = parseInternalUrl('orbit://search?q=orbit')
    expect(parsed?.page).toBe('search')
    expect(parsed?.query.get('q')).toBe('orbit')
  })

  it('rejects unknown pages', () => {
    expect(parseInternalUrl('orbit://evil')).toBeNull()
    expect(parseInternalUrl('https://example.com')).toBeNull()
  })
})
