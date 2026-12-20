import { describe, expect, it } from 'vitest'
import { invokeSchemas } from './index'

describe('invoke schemas', () => {
  it('accepts a navigation payload and requires non-empty input', () => {
    const schema = invokeSchemas['tabs:navigate']
    expect(schema.safeParse({ tabId: 't1', input: 'orbit://home' }).success).toBe(true)
    expect(schema.safeParse({ tabId: 't1', input: '' }).success).toBe(false)
    expect(schema.safeParse({ tabId: 't1' }).success).toBe(false)
  })

  it('rejects unknown settings keys and enum values', () => {
    const schema = invokeSchemas['settings:update']
    expect(schema.safeParse({ theme: 'dark' }).success).toBe(true)
    expect(schema.safeParse({ theme: 'neon' }).success).toBe(false)
    expect(schema.safeParse({ evil: true }).success).toBe(false)
  })

  it('rejects impossible layout bounds', () => {
    const schema = invokeSchemas['layout:set-bounds']
    expect(schema.safeParse({ x: 0, y: 0, width: 800, height: 600 }).success).toBe(true)
    expect(schema.safeParse({ x: -1, y: 0, width: 800, height: 600 }).success).toBe(false)
    expect(
      schema.safeParse({ x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 600 }).success,
    ).toBe(false)
  })

  it('caps history pagination and applies defaults', () => {
    const schema = invokeSchemas['history:search']
    const parsed = schema.parse({ query: 'orbit' })
    expect(parsed).toEqual({ query: 'orbit', limit: 100, offset: 0 })
    expect(schema.safeParse({ query: 'orbit', limit: 0 }).success).toBe(false)
    expect(schema.safeParse({ query: 'orbit', limit: 501 }).success).toBe(false)
  })

  it('keeps short text limits on orbit names', () => {
    const schema = invokeSchemas['orbits:create']
    expect(schema.safeParse({ name: 'Research', accentId: 'violet' }).success).toBe(true)
    expect(schema.safeParse({ name: '', accentId: 'violet' }).success).toBe(false)
    expect(schema.safeParse({ name: 'x'.repeat(201), accentId: 'violet' }).success).toBe(false)
  })

  it('only accepts known chrome commands', () => {
    const schema = invokeSchemas['command:run']
    expect(schema.safeParse({ command: 'new-tab' }).success).toBe(true)
    expect(schema.safeParse({ command: 'jump' }).success).toBe(true)
    expect(schema.safeParse({ command: 'launch-missiles' }).success).toBe(false)
    expect(schema.safeParse({}).success).toBe(false)
  })

  it('validates local/web search requests', () => {
    expect(invokeSchemas['search:local'].parse({ query: 'mdn' })).toEqual({ query: 'mdn', limit: 20 })
    expect(invokeSchemas['search:web'].parse({ query: 'rust', limit: 5 })).toEqual({ query: 'rust', limit: 5 })
    expect(invokeSchemas['search:web'].safeParse({ query: 'rust', limit: 999 }).success).toBe(false)
    expect(invokeSchemas['search:local'].safeParse({ query: 'x'.repeat(501) }).success).toBe(false)
  })
})
