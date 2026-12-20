import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { URL } from 'node:url'
import { foldText, fuzzyScore } from '@orbit/core'
import { Crawler } from './crawler.js'
import { SearchStore } from './store.js'

const PORT = Number(process.env.ORBIT_SEARCH_PORT ?? 4174)
const DATA_DIR = process.env.ORBIT_SEARCH_DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'data')
const DB_FILE = join(DATA_DIR, 'search.db')

const SEED_URLS = [
  'https://developer.mozilla.org/',
  'https://www.rust-lang.org/',
  'https://www.electronjs.org/',
  'https://react.dev/',
  'https://www.typescriptlang.org/',
  'https://www.sqlite.org/',
  'https://github.com/',
  'https://www.wikipedia.org/',
]

type SearchHit = {
  id: string
  url: string
  title: string
  snippet: string
  score: number
  host: string
  crawledAt: number
}

export function makeSnippet(content: string, query: string, fallback: string): string {
  const clean = content.replace(/\s+/g, ' ').trim()
  if (!clean) return fallback
  const qTokens = foldText(query).split(/\s+/).filter(Boolean)
  const lower = clean.toLowerCase()
  let idx = -1
  for (const token of qTokens) {
    idx = lower.indexOf(token.toLowerCase())
    if (idx >= 0) break
  }
  if (idx < 0) return (fallback || clean).slice(0, 220)
  const start = Math.max(0, idx - 70)
  const end = Math.min(clean.length, idx + 150)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < clean.length ? '…' : ''
  return prefix + clean.slice(start, end).trim() + suffix
}

export function score(query: string, doc: { title: string; url: string; snippet: string; content: string; crawledAt: number; host?: string }): number {
  const q = foldText(query)
  const qTokens = q.split(/\s+/).filter(Boolean)
  const title = fuzzyScore(query, doc.title)
  const urlScore = fuzzyScore(query, doc.url) * 0.7
  const snippet = fuzzyScore(query, doc.snippet) * 0.6
  const content = fuzzyScore(query, doc.content.slice(0, 4000)) * 0.35
  let s = Math.max(title, urlScore, snippet, content)

  const hay = foldText(`${doc.title} ${doc.url} ${doc.snippet} ${doc.content.slice(0, 2000)}`)
  const hayTokens = hay.split(/[^a-z0-9]+/).filter(Boolean)

  if (s <= 0) {
    if (qTokens.length > 0 && qTokens.every((t) => hayTokens.some((h) => h.startsWith(t) || h.includes(t)))) s = 0.32
  }
  if (s <= 0) return 0

  // Ranking signals: phrase/title match, token coverage, freshness.
  if (q.length >= 3 && foldText(doc.title).includes(q)) s += 0.12
  if (q.length >= 3 && hay.includes(q)) s += 0.05
  const coverage = qTokens.length
    ? qTokens.filter((t) => hayTokens.some((h) => h === t || h.startsWith(t))).length / qTokens.length
    : 0
  s += coverage * 0.08

  const ageDays = Math.max(0, Date.now() - doc.crawledAt) / 86_400_000
  const freshness = Math.exp(-ageDays / 30) * 0.08
  return s + freshness
}

function normalizeResultKey(url: string): string {
  try {
    const u = new URL(url)
    u.hash = ''
    u.hostname = u.hostname.toLowerCase()
    if ((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) u.port = ''
    if (u.pathname !== '/' && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1)
    return u.toString()
  } catch {
    return url
  }
}

function searchDocs(store: SearchStore, query: string, limit: number): SearchHit[] {
  const trimmed = query.trim()
  if (!trimmed) return []
  const seen = new Set<string>()
  return store
    .listDocs(1000)
    .map((doc) => ({ doc, score: score(trimmed, doc) }))
    .filter((entry) => entry.score > 0.15 && entry.doc.status < 400)
    .sort((a, b) => b.score - a.score || b.doc.crawledAt - a.doc.crawledAt)
    .filter(({ doc }) => {
      const key = normalizeResultKey(doc.url)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, limit)
    .map(({ doc, score: s }) => ({
      id: doc.url,
      url: doc.url,
      title: doc.title || doc.url,
      snippet: makeSnippet(doc.content || doc.snippet, trimmed, doc.snippet || doc.url),
      score: s,
      host: doc.host,
      crawledAt: doc.crawledAt,
    }))
}

function json(res: import('node:http').ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

async function readJson(req: import('node:http').IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk))
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw)
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true })
  const store = await SearchStore.open(DB_FILE)
  const crawler = new Crawler(store)

  if (store.countDocs() === 0 && store.queueSize() === 0) {
    for (const url of SEED_URLS) await crawler.enqueueUrl(url, 1)
    store.flush()
  }

  // Background crawl loop (polite). Also do a small warmup pass.
  crawler.startLoop(1500)
  void (async () => {
    for (let i = 0; i < 3; i++) {
      const r = await crawler.crawlOne()
      if (!r.ok && r.error === 'queue_empty') break
    }
  })()

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)

      if (req.method === 'GET' && url.pathname === '/api/health') {
        return json(res, 200, {
          ok: true,
          name: 'orbit-search',
          docs: store.countDocs(),
          queued: store.queueSize(),
        })
      }

      if (req.method === 'GET' && url.pathname === '/api/search') {
        const q = url.searchParams.get('q') ?? ''
        const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') ?? 10) || 10))
        const results = searchDocs(store, q, limit)
        return json(res, 200, { query: q, results, total: results.length, source: 'orbit-search-index' })
      }

      if (req.method === 'GET' && url.pathname === '/api/docs') {
        return json(res, 200, { docs: store.countDocs(), queued: store.queueSize() })
      }

      if (req.method === 'POST' && url.pathname === '/api/crawl') {
        const body = (await readJson(req)) as { url?: string; crawlNow?: boolean }
        const target = typeof body.url === 'string' ? body.url : ''
        if (!target) return json(res, 400, { error: 'url_required' })
        const normalized = await crawler.enqueueUrl(target, 5)
        if (!normalized) return json(res, 400, { error: 'invalid_url' })
        let result: unknown = null
        if (body.crawlNow) result = await crawler.crawlOne(normalized)
        store.flush()
        return json(res, 200, { ok: true, enqueued: normalized, result })
      }

      if (req.method === 'POST' && url.pathname === '/api/seed') {
        for (const seed of SEED_URLS) await crawler.enqueueUrl(seed, 1)
        store.flush()
        return json(res, 200, { ok: true, queued: store.queueSize() })
      }

      if (req.method === 'POST' && url.pathname === '/api/crawl/run') {
        const body = (await readJson(req)) as { steps?: number }
        const steps = Math.max(1, Math.min(10, Number(body.steps ?? 3) || 3))
        const results = [] as unknown[]
        for (let i = 0; i < steps; i++) results.push(await crawler.crawlOne())
        return json(res, 200, { ok: true, results, docs: store.countDocs(), queued: store.queueSize() })
      }

      return json(res, 404, { error: 'not_found' })
    } catch (error) {
      return json(res, 500, { error: String(error) })
    }
  })

  const shutdown = () => {
    crawler.stop()
    store.close()
    server.close(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[orbit-search] listening on http://127.0.0.1:${PORT} db=${DB_FILE}`)
  })
}

const isEntrypoint = (() => {
  const arg = process.argv[1]
  if (!arg) return false
  try {
    return import.meta.url === pathToFileURL(arg).href
  } catch {
    return false
  }
})()

if (isEntrypoint) {
  main().catch((error) => {
    console.error('[orbit-search] fatal', error)
    process.exit(1)
  })
}
