import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export type DocRow = {
  url: string
  title: string
  snippet: string
  content: string
  host: string
  status: number
  crawledAt: number
  nextCrawlAt: number
  etag: string | null
  lastModified: string | null
  contentHash: string | null
}

export type QueueRow = {
  url: string
  host: string
  priority: number
  enqueuedAt: number
  nextFetchAt: number
  attempts: number
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS docs (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  host TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  crawled_at INTEGER NOT NULL DEFAULT 0,
  next_crawl_at INTEGER NOT NULL DEFAULT 0,
  etag TEXT,
  last_modified TEXT,
  content_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_docs_host ON docs(host);
CREATE INDEX IF NOT EXISTS idx_docs_crawled ON docs(crawled_at DESC);
CREATE TABLE IF NOT EXISTS crawl_queue (
  url TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  enqueued_at INTEGER NOT NULL,
  next_fetch_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_queue_due ON crawl_queue(next_fetch_at ASC, priority DESC);
CREATE TABLE IF NOT EXISTS robots_cache (
  host TEXT PRIMARY KEY,
  robots_txt TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS host_state (
  host TEXT PRIMARY KEY,
  last_fetch_at INTEGER NOT NULL DEFAULT 0
);
`

function locateWasm(): string {
  // Resolve the wasm without relying on package.json exports.
  try {
    return require.resolve('sql.js/dist/sql-wasm.wasm')
  } catch {
    const entry = require.resolve('sql.js')
    return join(dirname(entry), 'sql-wasm.wasm')
  }
}

export class SearchStore {
  private constructor(
    private readonly file: string,
    private readonly db: SqlJsDatabase,
  ) {}

  static async open(file: string): Promise<SearchStore> {
    mkdirSync(dirname(file), { recursive: true })
    const wasmPath = locateWasm()
    const SQL = await initSqlJs({ locateFile: () => wasmPath })
    const db = existsSync(file) ? new SQL.Database(readFileSync(file)) : new SQL.Database()
    db.run('PRAGMA journal_mode=WAL;')
    db.run(SCHEMA)
    return new SearchStore(file, db)
  }

  flush(): void {
    const data = this.db.export()
    writeFileSync(this.file, Buffer.from(data))
  }

  close(): void {
    this.flush()
    this.db.close()
  }

  upsertDoc(doc: DocRow): void {
    this.db.run(
      `INSERT INTO docs (url,title,snippet,content,host,status,crawled_at,next_crawl_at,etag,last_modified,content_hash)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(url) DO UPDATE SET
         title=excluded.title,
         snippet=excluded.snippet,
         content=excluded.content,
         host=excluded.host,
         status=excluded.status,
         crawled_at=excluded.crawled_at,
         next_crawl_at=excluded.next_crawl_at,
         etag=excluded.etag,
         last_modified=excluded.last_modified,
         content_hash=excluded.content_hash`,
      [
        doc.url,
        doc.title,
        doc.snippet,
        doc.content,
        doc.host,
        doc.status,
        doc.crawledAt,
        doc.nextCrawlAt,
        doc.etag,
        doc.lastModified,
        doc.contentHash,
      ],
    )
  }

  getDoc(url: string): DocRow | null {
    const stmt = this.db.prepare(`SELECT * FROM docs WHERE url = ?`)
    try {
      stmt.bind([url])
      if (!stmt.step()) return null
      return this.rowToDoc(stmt.getAsObject() as Record<string, unknown>)
    } finally {
      stmt.free()
    }
  }

  listDocs(limit = 500): DocRow[] {
    const stmt = this.db.prepare(`SELECT * FROM docs ORDER BY crawled_at DESC LIMIT ?`)
    const out: DocRow[] = []
    try {
      stmt.bind([limit])
      while (stmt.step()) out.push(this.rowToDoc(stmt.getAsObject() as Record<string, unknown>))
      return out
    } finally {
      stmt.free()
    }
  }

  countDocs(): number {
    const stmt = this.db.prepare(`SELECT COUNT(*) as n FROM docs`)
    try {
      stmt.step()
      return Number((stmt.getAsObject() as { n: number }).n ?? 0)
    } finally {
      stmt.free()
    }
  }

  enqueue(url: string, host: string, priority = 0, nextFetchAt = Date.now()): void {
    this.db.run(
      `INSERT INTO crawl_queue (url,host,priority,enqueued_at,next_fetch_at,attempts)
       VALUES (?,?,?,?,?,0)
       ON CONFLICT(url) DO UPDATE SET
         priority=MAX(crawl_queue.priority, excluded.priority),
         next_fetch_at=MIN(crawl_queue.next_fetch_at, excluded.next_fetch_at)`,
      [url, host, priority, Date.now(), nextFetchAt],
    )
  }

  dequeueDue(now = Date.now()): QueueRow | null {
    const stmt = this.db.prepare(
      `SELECT * FROM crawl_queue WHERE next_fetch_at <= ? ORDER BY priority DESC, next_fetch_at ASC LIMIT 1`,
    )
    try {
      stmt.bind([now])
      if (!stmt.step()) return null
      const row = stmt.getAsObject() as Record<string, unknown>
      this.db.run(`DELETE FROM crawl_queue WHERE url = ?`, [String(row.url)])
      return {
        url: String(row.url),
        host: String(row.host),
        priority: Number(row.priority ?? 0),
        enqueuedAt: Number(row.enqueued_at ?? 0),
        nextFetchAt: Number(row.next_fetch_at ?? 0),
        attempts: Number(row.attempts ?? 0),
      }
    } finally {
      stmt.free()
    }
  }

  requeue(row: QueueRow, delayMs: number): void {
    this.db.run(
      `INSERT INTO crawl_queue (url,host,priority,enqueued_at,next_fetch_at,attempts)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(url) DO UPDATE SET next_fetch_at=excluded.next_fetch_at, attempts=excluded.attempts`,
      [row.url, row.host, row.priority, row.enqueuedAt, Date.now() + delayMs, row.attempts + 1],
    )
  }

  queueSize(): number {
    const stmt = this.db.prepare(`SELECT COUNT(*) as n FROM crawl_queue`)
    try {
      stmt.step()
      return Number((stmt.getAsObject() as { n: number }).n ?? 0)
    } finally {
      stmt.free()
    }
  }

  getRobots(host: string): { robotsTxt: string; fetchedAt: number } | null {
    const stmt = this.db.prepare(`SELECT robots_txt, fetched_at FROM robots_cache WHERE host = ?`)
    try {
      stmt.bind([host])
      if (!stmt.step()) return null
      const row = stmt.getAsObject() as { robots_txt: string; fetched_at: number }
      return { robotsTxt: row.robots_txt, fetchedAt: Number(row.fetched_at) }
    } finally {
      stmt.free()
    }
  }

  setRobots(host: string, robotsTxt: string): void {
    this.db.run(
      `INSERT INTO robots_cache (host, robots_txt, fetched_at) VALUES (?,?,?)
       ON CONFLICT(host) DO UPDATE SET robots_txt=excluded.robots_txt, fetched_at=excluded.fetched_at`,
      [host, robotsTxt, Date.now()],
    )
  }

  getHostLastFetch(host: string): number {
    const stmt = this.db.prepare(`SELECT last_fetch_at FROM host_state WHERE host = ?`)
    try {
      stmt.bind([host])
      if (!stmt.step()) return 0
      return Number((stmt.getAsObject() as { last_fetch_at: number }).last_fetch_at ?? 0)
    } finally {
      stmt.free()
    }
  }

  setHostLastFetch(host: string, at: number): void {
    this.db.run(
      `INSERT INTO host_state (host,last_fetch_at) VALUES (?,?)
       ON CONFLICT(host) DO UPDATE SET last_fetch_at=excluded.last_fetch_at`,
      [host, at],
    )
  }

  private rowToDoc(row: Record<string, unknown>): DocRow {
    return {
      url: String(row.url),
      title: String(row.title ?? ''),
      snippet: String(row.snippet ?? ''),
      content: String(row.content ?? ''),
      host: String(row.host ?? ''),
      status: Number(row.status ?? 0),
      crawledAt: Number(row.crawled_at ?? 0),
      nextCrawlAt: Number(row.next_crawl_at ?? 0),
      etag: row.etag == null ? null : String(row.etag),
      lastModified: row.last_modified == null ? null : String(row.last_modified),
      contentHash: row.content_hash == null ? null : String(row.content_hash),
    }
  }
}
