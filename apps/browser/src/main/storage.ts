import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js'
import {
  foldText,
  type BookmarkEntry,
  type FilterListStatus,
  type HistoryEntry,
  type OrbitInfo,
  type Settings,
  type ShieldStats,
  type ShieldPermissionDecision,
  type SitePermissionRule,
  type SiteShieldRule,
  type TabInfo,
} from '@orbit/shared'
import { defaultSettings, workspaceAccents, SEED_COLOR } from '@orbit/shared'
import { FILTER_LISTS } from '@orbit/adblock'

interface SettingRow {
  value: string
}

interface OrbitRow {
  id: string
  name: string
  accent_id: string
  seed: string
  position: number
}

interface TabRow {
  id: string
  orbit_id: string
  position: number
  kind: 'web' | 'internal'
  url: string
  title: string
  pinned: number
  favicon_url: string | null
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  title_fold TEXT NOT NULL DEFAULT '',
  url_fold TEXT NOT NULL DEFAULT '',
  visited_at INTEGER NOT NULL,
  visit_count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS history_visited ON history(visited_at DESC);
CREATE TABLE IF NOT EXISTS bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  title_fold TEXT NOT NULL DEFAULT '',
  url_fold TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orbits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  accent_id TEXT NOT NULL,
  seed TEXT NOT NULL,
  position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tabs (
  id TEXT PRIMARY KEY,
  orbit_id TEXT NOT NULL REFERENCES orbits(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  favicon_url TEXT
);
CREATE INDEX IF NOT EXISTS tabs_orbit ON tabs(orbit_id, position);
CREATE TABLE IF NOT EXISTS sessions (
  orbit_id TEXT PRIMARY KEY,
  active_tab_id TEXT
);
CREATE TABLE IF NOT EXISTS filter_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  rule_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS shield_rules (
  origin TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shield_stats (
  origin TEXT PRIMARY KEY,
  blocked INTEGER NOT NULL DEFAULT 0,
  allowed INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS permission_rules (
  origin TEXT NOT NULL,
  permission TEXT NOT NULL,
  decision TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (origin, permission)
);
`

export class OrbitDatabase {
  private db: SqlJsDatabase
  private persistTimer: NodeJS.Timeout | null = null
  private readonly file: string

  private constructor(db: SqlJsDatabase, file: string) {
    this.db = db
    this.file = file
  }

  static async open(file: string): Promise<{ db: OrbitDatabase; store: ProfileStore }> {
    mkdirSync(dirname(file), { recursive: true })
    const init = await initSqlJs({
      locateFile: () => join(__dirname, 'sql-wasm.wasm'),
    })
    const existing = existsSync(file) ? readFileSync(file) : undefined
    const db = existing ? new init.Database(existing) : new init.Database()
    db.run(SCHEMA)
    const instance = new OrbitDatabase(db, file)
    const store = new ProfileStore(instance)
    store.bootstrap()
    return { db: instance, store }
  }

  all<T>(sql: string, params: unknown[] = []): T[] {
    const statement = this.db.prepare(sql)
    try {
      statement.bind(params as never)
      const rows: T[] = []
      while (statement.step()) rows.push(statement.getAsObject() as T)
      return rows
    } finally {
      statement.free()
    }
  }

  get<T>(sql: string, params: unknown[] = []): T | undefined {
    return this.all<T>(sql, params)[0]
  }

  run(sql: string, params: unknown[] = []): void {
    this.db.run(sql, params as never)
    this.schedulePersist()
  }

  transaction(fn: () => void): void {
    this.db.run('BEGIN')
    try {
      fn()
      this.db.run('COMMIT')
      this.schedulePersist()
    } catch (error) {
      this.db.run('ROLLBACK')
      throw error
    }
  }

  schedulePersist(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => this.flush(), 400)
    this.persistTimer.unref?.()
  }

  flush(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    const bytes = this.db.export()
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, Buffer.from(bytes))
  }

  close(): void {
    this.flush()
    this.db.close()
  }
}

export interface SessionSnapshot {
  tabs: TabInfo[]
  activeTabId: string | null
}

/**
 * All profile reads/writes. Kept synchronous and parameterised: the SQLite
 * database is the source of truth, the renderer only ever sees snapshots.
 */
export class ProfileStore {
  constructor(private readonly db: OrbitDatabase) {}

  bootstrap(): void {
    for (const list of FILTER_LISTS) {
      this.db.run(
        `INSERT OR IGNORE INTO filter_lists (id, name, description, enabled, rule_count)
         VALUES (?,?,?,1,?)`,
        [
          list.id,
          list.name,
          list.description,
          list.rules.filter(
            (raw) => raw.trim() && !raw.trim().startsWith('!') && !raw.includes('##'),
          ).length,
        ],
      )
    }

    const orbitCount = this.db.get<{ count: number }>('SELECT COUNT(*) AS count FROM orbits')
    if ((orbitCount?.count ?? 0) > 0) return

    const seeds = [
      { id: 'personal', name: 'Personal', accentId: 'nova' },
      { id: 'work', name: 'Work', accentId: 'comet' },
      { id: 'reading', name: 'Reading', accentId: 'grove' },
    ]
    this.db.transaction(() => {
      seeds.forEach((orbit, index) => {
        const accent = workspaceAccents.find((a) => a.id === orbit.accentId)
        this.db.run('INSERT INTO orbits (id, name, accent_id, seed, position) VALUES (?,?,?,?,?)', [
          orbit.id,
          orbit.name,
          orbit.accentId,
          accent?.seed ?? SEED_COLOR,
          index,
        ])
      })
      this.db.run(
        'INSERT INTO tabs (id, orbit_id, position, kind, url, title, pinned) VALUES (?,?,?,?,?,?,0)',
        [crypto.randomUUID(), 'personal', 0, 'internal', 'orbit://home', 'Home'],
      )
    })
  }

  // --- Settings -----------------------------------------------------------

  getSettings(): Settings {
    const row = this.db.get<SettingRow>('SELECT value FROM settings WHERE key = ?', ['profile'])
    if (!row) return { ...defaultSettings }
    try {
      return { ...defaultSettings, ...(JSON.parse(row.value) as Partial<Settings>) }
    } catch {
      return { ...defaultSettings }
    }
  }

  saveSettings(settings: Settings): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ['profile', JSON.stringify(settings)],
    )
  }

  // --- Orbits -------------------------------------------------------------

  listOrbits(): OrbitInfo[] {
    return this.db.all<OrbitRow>('SELECT * FROM orbits ORDER BY position ASC').map((row) => ({
      id: row.id,
      name: row.name,
      accentId: row.accent_id,
      seed: row.seed,
      position: row.position,
    }))
  }

  createOrbit(name: string, accent: { id: string; seed: string }): OrbitInfo {
    const position =
      (this.db.get<{ max: number | null }>('SELECT MAX(position) AS max FROM orbits')?.max ?? -1) +
      1
    const orbit: OrbitInfo = {
      id: crypto.randomUUID(),
      name,
      accentId: accent.id,
      seed: accent.seed,
      position,
    }
    this.db.run('INSERT INTO orbits (id, name, accent_id, seed, position) VALUES (?,?,?,?,?)', [
      orbit.id,
      orbit.name,
      orbit.accentId,
      orbit.seed,
      orbit.position,
    ])
    return orbit
  }

  updateOrbit(id: string, patch: { name?: string; accentId?: string; seed?: string }): void {
    if (patch.name !== undefined) {
      this.db.run('UPDATE orbits SET name = ? WHERE id = ?', [patch.name, id])
    }
    if (patch.accentId !== undefined) {
      const seed = patch.seed ?? workspaceAccents.find((a) => a.id === patch.accentId)?.seed
      this.db.run('UPDATE orbits SET accent_id = ?, seed = COALESCE(?, seed) WHERE id = ?', [
        patch.accentId,
        seed ?? null,
        id,
      ])
    }
  }

  // --- Tabs / sessions ----------------------------------------------------

  loadSession(): { tabs: TabInfo[]; sessions: Map<string, string | null> } {
    const rows = this.db.all<TabRow>('SELECT * FROM tabs ORDER BY orbit_id, position ASC')
    const tabs: TabInfo[] = rows.map((row) => ({
      id: row.id,
      orbitId: row.orbit_id,
      kind: row.kind,
      url: row.url,
      title: row.title,
      faviconUrl: row.favicon_url ?? undefined,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      pinned: row.pinned === 1,
    }))
    const sessions = new Map<string, string | null>()
    for (const row of this.db.all<{ orbit_id: string; active_tab_id: string | null }>(
      'SELECT * FROM sessions',
    )) {
      sessions.set(row.orbit_id, row.active_tab_id)
    }
    return { tabs, sessions }
  }

  saveSession(tabs: TabInfo[], activeByOrbit: Map<string, string | null>): void {
    this.db.transaction(() => {
      this.db.run('DELETE FROM tabs')
      tabs.forEach((tab, index) => {
        this.db.run(
          `INSERT INTO tabs (id, orbit_id, position, kind, url, title, pinned, favicon_url)
           VALUES (?,?,?,?,?,?,?,?)`,
          [
            tab.id,
            tab.orbitId,
            index,
            tab.kind,
            tab.url,
            tab.title,
            tab.pinned ? 1 : 0,
            tab.faviconUrl ?? null,
          ],
        )
      })
      for (const [orbitId, activeTabId] of activeByOrbit) {
        this.db.run(
          'INSERT INTO sessions (orbit_id, active_tab_id) VALUES (?,?) ON CONFLICT(orbit_id) DO UPDATE SET active_tab_id=excluded.active_tab_id',
          [orbitId, activeTabId],
        )
      }
    })
  }

  // --- History ------------------------------------------------------------

  addVisit(rawUrl: string, title: string): void {
    const now = Date.now()
    const foldedTitle = foldText(title)
    const foldedUrl = foldText(rawUrl)
    this.db.run(
      `INSERT INTO history (url, title, title_fold, url_fold, visited_at, visit_count, created_at)
       VALUES (?,?,?,?,?,1,?)
       ON CONFLICT(url) DO UPDATE SET
         visited_at = excluded.visited_at,
         visit_count = history.visit_count + 1,
         title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE history.title END,
         title_fold = CASE WHEN excluded.title <> '' THEN excluded.title_fold ELSE history.title_fold END`,
      [rawUrl, title, foldedTitle, foldedUrl, now, now],
    )
  }

  updateVisitTitle(rawUrl: string, title: string): void {
    if (!title) return
    this.db.run('UPDATE history SET title = ?, title_fold = ? WHERE url = ?', [
      title,
      foldText(title),
      rawUrl,
    ])
  }

  searchHistory(
    query: string,
    limit: number,
    offset: number,
  ): { items: HistoryEntry[]; total: number } {
    const folded = foldText(query)
    const pattern = `%${folded}%`
    const where = folded ? 'WHERE title_fold LIKE ? OR url_fold LIKE ?' : ''
    const params = folded ? [pattern, pattern] : []
    const total =
      this.db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM history ${where}`, params)
        ?.count ?? 0
    const items = this.db
      .all<{ id: number; url: string; title: string; visited_at: number; visit_count: number }>(
        `SELECT id, url, title, visited_at, visit_count FROM history ${where} ORDER BY visited_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      )
      .map((row) => ({
        id: row.id,
        url: row.url,
        title: row.title,
        visitedAt: row.visited_at,
        visitCount: row.visit_count,
      }))
    return { items, total }
  }

  recentHistory(limit: number): HistoryEntry[] {
    return this.db
      .all<{ id: number; url: string; title: string; visited_at: number; visit_count: number }>(
        'SELECT id, url, title, visited_at, visit_count FROM history ORDER BY visited_at DESC LIMIT ?',
        [limit],
      )
      .map((row) => ({
        id: row.id,
        url: row.url,
        title: row.title,
        visitedAt: row.visited_at,
        visitCount: row.visit_count,
      }))
  }

  historyForSuggestions(limit = 2000): HistoryEntry[] {
    return this.db
      .all<{ id: number; url: string; title: string; visited_at: number; visit_count: number }>(
        'SELECT id, url, title, visited_at, visit_count FROM history ORDER BY visited_at DESC LIMIT ?',
        [limit],
      )
      .map((row) => ({
        id: row.id,
        url: row.url,
        title: row.title,
        visitedAt: row.visited_at,
        visitCount: row.visit_count,
      }))
  }

  removeHistory(id: number): void {
    this.db.run('DELETE FROM history WHERE id = ?', [id])
  }

  clearHistory(): void {
    this.db.run('DELETE FROM history')
  }

  topSites(limit = 8): { url: string; title: string; visitCount: number }[] {
    return this.db
      .all<{ url: string; title: string; visit_count: number }>(
        'SELECT url, title, visit_count FROM history ORDER BY visit_count DESC, visited_at DESC LIMIT ?',
        [limit],
      )
      .map((row) => ({ url: row.url, title: row.title, visitCount: row.visit_count }))
  }

  // --- Bookmarks ----------------------------------------------------------

  listBookmarks(query = ''): BookmarkEntry[] {
    const folded = foldText(query)
    const rows = folded
      ? this.db.all<{ id: number; url: string; title: string; created_at: number }>(
          'SELECT id, url, title, created_at FROM bookmarks WHERE title_fold LIKE ? OR url_fold LIKE ? ORDER BY created_at DESC',
          [`%${folded}%`, `%${folded}%`],
        )
      : this.db.all<{ id: number; url: string; title: string; created_at: number }>(
          'SELECT id, url, title, created_at FROM bookmarks ORDER BY created_at DESC',
        )
    return rows.map((row) => ({
      id: row.id,
      url: row.url,
      title: row.title,
      createdAt: row.created_at,
    }))
  }

  isBookmarked(url: string): boolean {
    return Boolean(this.db.get('SELECT id FROM bookmarks WHERE url = ?', [url]))
  }

  toggleBookmark(url: string, title: string): boolean {
    const existing = this.db.get<{ id: number }>('SELECT id FROM bookmarks WHERE url = ?', [url])
    if (existing) {
      this.db.run('DELETE FROM bookmarks WHERE id = ?', [existing.id])
      return false
    }
    this.db.run(
      'INSERT INTO bookmarks (url, title, title_fold, url_fold, created_at) VALUES (?,?,?,?,?)',
      [url, title, foldText(title), foldText(url), Date.now()],
    )
    return true
  }

  removeBookmark(id: number): void {
    this.db.run('DELETE FROM bookmarks WHERE id = ?', [id])
  }

  // --- Shield -------------------------------------------------------------

  listFilterLists(): FilterListStatus[] {
    return this.db
      .all<{
        id: string
        name: string
        description: string
        enabled: number
        rule_count: number
      }>('SELECT * FROM filter_lists ORDER BY id ASC')
      .map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        enabled: row.enabled === 1,
        ruleCount: row.rule_count,
      }))
  }

  setFilterListEnabled(id: string, enabled: boolean): boolean {
    const result = this.db.get<{ id: string }>('SELECT id FROM filter_lists WHERE id = ?', [id])
    if (!result) return false
    this.db.run('UPDATE filter_lists SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id])
    return true
  }

  enabledFilterListIds(): string[] {
    return this.db
      .all<{ id: string }>('SELECT id FROM filter_lists WHERE enabled = 1 ORDER BY id ASC')
      .map((row) => row.id)
  }

  getSiteShield(origin: string): SiteShieldRule | null {
    const row = this.db.get<{ origin: string; enabled: number; updated_at: number }>(
      'SELECT * FROM shield_rules WHERE origin = ?',
      [origin],
    )
    if (!row) return null
    return { origin: row.origin, enabled: row.enabled === 1, updatedAt: row.updated_at }
  }

  setSiteShield(origin: string, enabled: boolean): SiteShieldRule {
    const rule: SiteShieldRule = { origin, enabled, updatedAt: Date.now() }
    this.db.run(
      `INSERT INTO shield_rules (origin, enabled, updated_at) VALUES (?,?,?)
       ON CONFLICT(origin) DO UPDATE SET enabled=excluded.enabled, updated_at=excluded.updated_at`,
      [origin, enabled ? 1 : 0, rule.updatedAt],
    )
    return rule
  }

  getShieldStats(origin: string): ShieldStats {
    const row = this.db.get<{
      origin: string
      blocked: number
      allowed: number
      updated_at: number
    }>('SELECT * FROM shield_stats WHERE origin = ?', [origin])
    return {
      origin,
      blocked: row?.blocked ?? 0,
      allowed: row?.allowed ?? 0,
      updatedAt: row?.updated_at ?? 0,
    }
  }

  recordShieldRequest(origin: string, blocked: number, allowed: number): void {
    const now = Date.now()
    this.db.run(
      `INSERT INTO shield_stats (origin, blocked, allowed, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(origin) DO UPDATE SET
         blocked = shield_stats.blocked + excluded.blocked,
         allowed = shield_stats.allowed + excluded.allowed,
         updated_at = excluded.updated_at`,
      [origin, blocked, allowed, now],
    )
  }


  shieldTotalBlocked(): number {
    return this.db.get<{ total: number }>(
      'SELECT COALESCE(SUM(blocked), 0) AS total FROM shield_stats',
    )?.total ?? 0
  }

  getPermissionRule(origin: string, permission: string): SitePermissionRule | null {
    const row = this.db.get<{
      origin: string
      permission: string
      decision: string
      updated_at: number
    }>('SELECT * FROM permission_rules WHERE origin = ? AND permission = ?', [origin, permission])
    if (!row) return null
    return {
      origin: row.origin,
      permission: row.permission,
      decision: row.decision === 'allow' ? 'allow' : 'deny',
      updatedAt: row.updated_at,
    }
  }

  listPermissionRules(origin: string): SitePermissionRule[] {
    return this.db
      .all<{ origin: string; permission: string; decision: string; updated_at: number }>(
        'SELECT * FROM permission_rules WHERE origin = ? ORDER BY permission ASC',
        [origin],
      )
      .map((row) => ({
        origin: row.origin,
        permission: row.permission,
        decision: row.decision === 'allow' ? 'allow' : 'deny',
        updatedAt: row.updated_at,
      }))
  }

  setPermissionRule(
    origin: string,
    permission: string,
    decision: Exclude<ShieldPermissionDecision, 'ask'>,
  ): SitePermissionRule {
    const rule: SitePermissionRule = { origin, permission, decision, updatedAt: Date.now() }
    this.db.run(
      `INSERT INTO permission_rules (origin, permission, decision, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(origin, permission) DO UPDATE SET
         decision=excluded.decision, updated_at=excluded.updated_at`,
      [origin, permission, decision, rule.updatedAt],
    )
    return rule
  }

  clearPermissionRules(origin: string): void {
    this.db.run('DELETE FROM permission_rules WHERE origin = ?', [origin])
  }
}

