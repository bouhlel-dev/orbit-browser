import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SearchStore } from './store'

describe('SearchStore', () => {
  it('dedupes queue entries and keeps highest priority / earliest due time', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orbit-search-store-'))
    const file = join(dir, 'search.db')
    const store = await SearchStore.open(file)
    try {
      store.enqueue('https://example.com/a', 'example.com', 1, 1000)
      store.enqueue('https://example.com/a', 'example.com', 5, 2000)
      store.enqueue('https://example.com/a', 'example.com', 2, 500)
      expect(store.queueSize()).toBe(1)

      const row = store.dequeueDue(1000)
      expect(row?.url).toBe('https://example.com/a')
      expect(row?.priority).toBe(5)
      expect(row?.nextFetchAt).toBe(500)
      expect(store.queueSize()).toBe(0)
    } finally {
      store.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('persists docs across reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orbit-search-store-'))
    const file = join(dir, 'search.db')
    const store = await SearchStore.open(file)
    store.upsertDoc({
      url: 'https://example.com/',
      title: 'Example',
      snippet: 'Snippet',
      content: 'Content',
      host: 'example.com',
      status: 200,
      crawledAt: 123,
      nextCrawlAt: 456,
      etag: null,
      lastModified: null,
      contentHash: 'abc',
    })
    store.flush()
    store.close()

    const reopened = await SearchStore.open(file)
    try {
      expect(reopened.countDocs()).toBe(1)
      expect(reopened.getDoc('https://example.com/')?.title).toBe('Example')
    } finally {
      reopened.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
