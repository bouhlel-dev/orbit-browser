import { createHash } from 'node:crypto'
import type { SearchStore, QueueRow } from './store.js'

const USER_AGENT = 'OrbitSearchBot/0.1 (+local-dev; polite; contact=local)'
const FETCH_TIMEOUT_MS = 10_000
const MAX_BYTES = 512_000
const PER_HOST_DELAY_MS = 2_000
const DEFAULT_FRESHNESS_MS = 24 * 60 * 60 * 1000
const ROBOTS_TTL_MS = 6 * 60 * 60 * 1000

export type CrawlResult = {
  ok: boolean
  url: string
  status?: number
  title?: string
  error?: string
}

export function normalizeUrl(input: string): string | null {
  try {
    const url = new URL(input)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.hash = ''
    url.hostname = url.hostname.toLowerCase()
    if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) {
      url.port = ''
    }
    // Drop common tracking params and normalize query ordering.
    const drop = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src'])
    const kept = [...url.searchParams.entries()]
      .filter(([key]) => {
        const lower = key.toLowerCase()
        return !lower.startsWith('utm_') && !drop.has(lower)
      })
      .sort(([a], [b]) => a.localeCompare(b))
    url.search = ''
    for (const [k, v] of kept) url.searchParams.append(k, v)
    if (url.pathname !== '/' && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1)
    return url.toString()
  } catch {
    return null
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function hashText(text: string): string {
  return createHash('sha1').update(text).digest('hex')
}

export function extractSitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)]
    .map((m) => decodeEntities((m[1] ?? '').trim()))
    .filter(Boolean)
}

export function stripHtml(html: string): { title: string; snippet: string; text: string; links: string[] } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = decodeEntities(titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)

  const metaDesc =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i)?.[1] ??
    ''
  const snippet = decodeEntities(metaDesc).replace(/\s+/g, ' ').trim().slice(0, 300)

  const links: string[] = []
  const hrefRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>/gi
  let m: RegExpExecArray | null
  while ((m = hrefRe.exec(html))) {
    const href = decodeEntities(m[1] ?? '').trim()
    if (href) links.push(href)
  }

  const text = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20_000)

  return { title, snippet: snippet || text.slice(0, 220), text, links }
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

type RobotsRules = { allows: string[]; disallows: string[]; crawlDelayMs?: number; sitemaps: string[] }

export function parseRobots(txt: string): RobotsRules {
  const lines = txt.split(/\r?\n/)
  let active = false
  let seenAgent = false
  const allows: string[] = []
  const disallows: string[] = []
  const sitemaps: string[] = []
  let crawlDelayMs: number | undefined
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim()
    if (!line) continue
    const [kRaw, ...rest] = line.split(':')
    const key = (kRaw ?? '').trim().toLowerCase()
    const value = rest.join(':').trim()
    if (key === 'user-agent') {
      const agent = value.toLowerCase()
      // Only apply first matching group (* or orbitsearchbot). If we were active and see a new UA, stop.
      if (seenAgent && active) active = false
      const matches = agent === '*' || agent.includes('orbitsearchbot')
      if (matches) {
        active = true
        seenAgent = true
      } else if (!seenAgent) {
        active = false
      }
    } else if (active && key === 'disallow') {
      if (value) disallows.push(value)
    } else if (active && key === 'allow') {
      if (value) allows.push(value)
    } else if (active && key === 'crawl-delay') {
      const secs = Number(value)
      if (Number.isFinite(secs) && secs >= 0) crawlDelayMs = Math.min(secs * 1000, 10_000)
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(value)
    }
  }
  return { allows, disallows, crawlDelayMs, sitemaps }
}

function patternMatches(pattern: string, path: string): boolean {
  if (pattern === '') return false
  const endAnchor = pattern.endsWith('$')
  const raw = endAnchor ? pattern.slice(0, -1) : pattern
  const parts = raw.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp('^' + parts.join('.*') + (endAnchor ? '$' : ''))
  return re.test(path)
}

export function pathAllowed(rules: RobotsRules, path: string): boolean {
  // longest match wins; allow beats disallow on tie
  let best: { type: 'allow' | 'disallow'; len: number } | null = null
  for (const p of rules.disallows) {
    if (patternMatches(p, path)) {
      const len = p.replace(/\*/g, '').length
      if (!best || len > best.len) best = { type: 'disallow', len }
    }
  }
  for (const p of rules.allows) {
    if (patternMatches(p, path)) {
      const len = p.replace(/\*/g, '').length
      if (!best || len >= best.len) best = { type: 'allow', len }
    }
  }
  return best?.type !== 'disallow'
}

async function fetchText(url: string): Promise<{ status: number; text: string; etag: string | null; lastModified: string | null }> {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1' },
  })
  const buf = await res.arrayBuffer()
  const limited = Buffer.from(buf).subarray(0, MAX_BYTES).toString('utf8')
  return {
    status: res.status,
    text: limited,
    etag: res.headers.get('etag'),
    lastModified: res.headers.get('last-modified'),
  }
}

export class Crawler {
  private running = false
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly store: SearchStore) {}

  async getRobotsRules(host: string): Promise<RobotsRules> {
    let cached = this.store.getRobots(host)
    if (!cached || Date.now() - cached.fetchedAt > ROBOTS_TTL_MS) {
      try {
        const robotsUrl = `https://${host}/robots.txt`
        const res = await fetch(robotsUrl, {
          signal: AbortSignal.timeout(5000),
          headers: { 'user-agent': USER_AGENT, accept: 'text/plain,*/*' },
        })
        const txt = res.ok ? (await res.text()).slice(0, 100_000) : ''
        this.store.setRobots(host, txt)
        cached = { robotsTxt: txt, fetchedAt: Date.now() }
      } catch {
        // If robots cannot be fetched, default to allow (common pragmatic choice) but be polite.
        this.store.setRobots(host, '')
        cached = { robotsTxt: '', fetchedAt: Date.now() }
      }
    }
    return parseRobots(cached.robotsTxt)
  }

  async canFetch(url: string): Promise<{ allowed: boolean; crawlDelayMs?: number; sitemaps: string[] }> {
    const host = hostOf(url)
    if (!host) return { allowed: false, sitemaps: [] }
    const rules = await this.getRobotsRules(host)
    const path = new URL(url).pathname || '/'
    return { allowed: pathAllowed(rules, path), crawlDelayMs: rules.crawlDelayMs, sitemaps: rules.sitemaps }
  }

  async enqueueUrl(input: string, priority = 0): Promise<string | null> {
    const normalized = normalizeUrl(input)
    if (!normalized) return null
    const host = hostOf(normalized)
    if (!host) return null
    this.store.enqueue(normalized, host, priority, Date.now())
    return normalized
  }

  async ingestSitemaps(host: string, sitemaps: string[], limit = 50): Promise<number> {
    let added = 0
    for (const sitemapUrl of sitemaps.slice(0, 3)) {
      try {
        const res = await fetch(sitemapUrl, {
          signal: AbortSignal.timeout(5000),
          headers: { 'user-agent': USER_AGENT, accept: 'application/xml,text/xml,*/*' },
        })
        if (!res.ok) continue
        const xml = (await res.text()).slice(0, 500_000)
        const locs = extractSitemapLocs(xml)
        for (const loc of locs) {
          const normalized = normalizeUrl(loc)
          if (!normalized) continue
          if (hostOf(normalized) !== host) continue
          this.store.enqueue(normalized, host, 0, Date.now() + 10_000)
          added++
          if (added >= limit) return added
        }
      } catch {
        // ignore sitemap errors
      }
    }
    return added
  }

  async crawlOne(target?: string): Promise<CrawlResult> {
    const now = Date.now()
    let row: QueueRow | null = null
    if (target) {
      const normalized = normalizeUrl(target)
      if (!normalized) return { ok: false, url: target, error: 'invalid_url' }
      row = { url: normalized, host: hostOf(normalized), priority: 10, enqueuedAt: now, nextFetchAt: now, attempts: 0 }
    } else {
      row = this.store.dequeueDue(now)
    }
    if (!row) return { ok: false, url: '', error: 'queue_empty' }

    const robots = await this.canFetch(row.url)

    // Per-host politeness (respect crawl-delay when present)
    const last = this.store.getHostLastFetch(row.host)
    const delay = Math.max(PER_HOST_DELAY_MS, robots.crawlDelayMs ?? 0)
    const wait = delay - (now - last)
    if (wait > 0) {
      this.store.requeue(row, wait)
      return { ok: false, url: row.url, error: 'deferred_politeness' }
    }

    // Ingest sitemap URLs once per robots fetch window (best-effort).
    if (robots.sitemaps.length > 0) {
      await this.ingestSitemaps(row.host, robots.sitemaps, 20)
    }

    if (!robots.allowed) {
      this.store.upsertDoc({
        url: row.url,
        title: '',
        snippet: 'Blocked by robots.txt',
        content: '',
        host: row.host,
        status: 451,
        crawledAt: now,
        nextCrawlAt: now + DEFAULT_FRESHNESS_MS * 7,
        etag: null,
        lastModified: null,
        contentHash: null,
      })
      this.store.flush()
      return { ok: false, url: row.url, error: 'robots_disallow', status: 451 }
    }

    this.store.setHostLastFetch(row.host, Date.now())
    try {
      const res = await fetchText(row.url)
      if (res.status >= 400) {
        this.store.upsertDoc({
          url: row.url,
          title: '',
          snippet: `HTTP ${res.status}`,
          content: '',
          host: row.host,
          status: res.status,
          crawledAt: now,
          nextCrawlAt: now + DEFAULT_FRESHNESS_MS,
          etag: res.etag,
          lastModified: res.lastModified,
          contentHash: null,
        })
        this.store.flush()
        return { ok: false, url: row.url, status: res.status, error: `http_${res.status}` }
      }

      const { title, snippet, text, links } = stripHtml(res.text)
      const contentHash = hashText(text)
      this.store.upsertDoc({
        url: row.url,
        title: title || row.url,
        snippet,
        content: text,
        host: row.host,
        status: res.status,
        crawledAt: now,
        nextCrawlAt: now + DEFAULT_FRESHNESS_MS,
        etag: res.etag,
        lastModified: res.lastModified,
        contentHash,
      })

      // Enqueue a small number of same-host discovered links.
      const sameHost = links
        .map((href) => {
          try {
            return normalizeUrl(new URL(href, row!.url).toString())
          } catch {
            return null
          }
        })
        .filter((u): u is string => typeof u === 'string' && hostOf(u) === row!.host)
      const unique = [...new Set(sameHost)].slice(0, 10)
      for (const link of unique) {
        const existing = this.store.getDoc(link)
        if (!existing || existing.nextCrawlAt <= now) {
          this.store.enqueue(link, row.host, 0, now + 5_000)
        }
      }

      this.store.flush()
      return { ok: true, url: row.url, status: res.status, title: title || row.url }
    } catch (error) {
      if (row.attempts < 2) this.store.requeue(row, 30_000 * (row.attempts + 1))
      this.store.flush()
      return { ok: false, url: row.url, error: String(error) }
    }
  }

  startLoop(intervalMs = 1500): void {
    if (this.running) return
    this.running = true
    const tick = async () => {
      if (!this.running) return
      try {
        const r = await this.crawlOne()
        // Persist progress even when nothing was crawled (deferred/empty queue).
        if (!r.ok) this.store.flush()
      } catch {
        // keep loop alive
      }
      this.timer = setTimeout(tick, intervalMs)
    }
    this.timer = setTimeout(tick, intervalMs)
  }

  stop(): void {
    this.running = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
