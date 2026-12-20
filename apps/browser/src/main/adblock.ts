import type { Session, WebContents } from 'electron'
import { createAdblockEngine, type AdblockEngine } from '@orbit/adblock'
import { originOf, type PermissionRequest, type ShieldStatus, type TabInfo } from '@orbit/shared'
import type { ProfileStore } from './storage'

interface PendingPermission {
  request: PermissionRequest
  resolve: (allowed: boolean) => void
  timer: NodeJS.Timeout
}

export interface ShieldServiceDeps {
  store: ProfileStore
  onStateChange: () => void
  onPermissionRequest: (request: PermissionRequest) => void
}

/**
 * Owns the local filter engine, per-site state and permission prompts. The
 * renderer only ever sees validated status objects; request blocking happens
 * here, in the main process, before anything reaches a web view.
 */
export class ShieldService {
  private engine: AdblockEngine
  private tabResolver: ((webContentsId: number) => TabInfo | undefined) | null = null
  private readonly pending = new Map<string, PendingPermission>()
  private statsBuffer = new Map<string, { blocked: number; allowed: number }>()
  private statsTimer: NodeJS.Timeout | null = null

  constructor(private readonly deps: ShieldServiceDeps) {
    this.engine = createAdblockEngine(deps.store.enabledFilterListIds())
  }

  bindTabResolver(resolver: (webContentsId: number) => TabInfo | undefined): void {
    this.tabResolver = resolver
  }

  blockedTotal(): number {
    return this.deps.store.shieldTotalBlocked()
  }

  status(origin: string): ShieldStatus {
    const store = this.deps.store
    const site = origin ? store.getSiteShield(origin) : null
    const stats = store.getShieldStats(origin)
    return {
      enabled: store.getSettings().shieldEnabled,
      origin,
      siteEnabled: site?.enabled ?? true,
      blocked: origin ? stats.blocked : store.shieldTotalBlocked(),
      allowed: origin ? stats.allowed : 0,
      ruleCount: this.engine.ruleCount,
      lists: store.listFilterLists().map((list) => ({
        ...list,
        enabled: list.enabled && store.getSettings().shieldEnabled,
      })),
      permissions: origin ? store.listPermissionRules(origin) : [],
    }
  }

  setSiteEnabled(origin: string, enabled: boolean): ShieldStatus {
    this.deps.store.setSiteShield(origin, enabled)
    this.deps.onStateChange()
    return this.status(origin)
  }

  resetSite(origin: string): ShieldStatus {
    const rule = this.deps.store.getSiteShield(origin)
    if (rule) this.deps.store.setSiteShield(origin, true)
    this.deps.store.clearPermissionRules(origin)
    this.deps.onStateChange()
    return this.status(origin)
  }

  setListEnabled(listId: string, enabled: boolean) {
    const ok = this.deps.store.setFilterListEnabled(listId, enabled)
    if (!ok) return this.deps.store.listFilterLists()
    this.engine.setEnabledLists(this.deps.store.enabledFilterListIds())
    this.deps.onStateChange()
    return this.deps.store.listFilterLists()
  }

  refreshLists(): void {
    this.engine.setEnabledLists(this.deps.store.enabledFilterListIds())
  }

  permissions(origin: string) {
    return this.deps.store.listPermissionRules(origin)
  }

  resolvePermission(requestId: string, decision: 'allow' | 'deny', remember = false): void {
    const pending = this.pending.get(requestId)
    if (!pending) return
    clearTimeout(pending.timer)
    this.pending.delete(requestId)
    if (remember) {
      this.deps.store.setPermissionRule(pending.request.origin, pending.request.permission, decision)
    }
    pending.resolve(decision === 'allow')
    this.deps.onStateChange()
  }

  requestPermission(tabId: string, origin: string, permission: string): Promise<boolean> {
    for (const entry of this.pending.values()) {
      if (entry.request.origin === origin && entry.request.permission === permission) {
        return new Promise<boolean>((resolve) => {
          const previous = entry.resolve
          entry.resolve = (allowed) => {
            previous(allowed)
            resolve(allowed)
          }
        })
      }
    }

    const request: PermissionRequest = {
      id: crypto.randomUUID(),
      tabId,
      origin,
      permission,
    }
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(request.id)
        resolve(false)
      }, 30_000)
      this.pending.set(request.id, { request, resolve, timer })
      this.deps.onPermissionRequest(request)
    })
  }

  configureSession(session: Session): void {
    session.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
      const webContentsId = (details as { webContentsId?: number }).webContentsId
      const tab = webContentsId === undefined ? undefined : this.tabResolver?.(webContentsId)
      const sourceUrl = tab?.url ?? (details as { documentUrl?: string }).documentUrl ?? ''
      const origin = originOf(sourceUrl)
      const resourceType = String((details as { resourceType?: string }).resourceType ?? 'other')

      if (!origin || resourceType === 'mainFrame' || resourceType === 'subFrame') {
        callback({})
        return
      }
      if (!this.isActive(origin)) {
        this.record(origin, 0, 1)
        callback({})
        return
      }

      const match = this.engine.shouldBlock(details.url, resourceType, sourceUrl)
      if (match.blocked) {
        this.record(origin, 1, 0)
        callback({ cancel: true })
        return
      }
      this.record(origin, 0, 1)
      callback({})
    })
  }

  applyCosmetics(tab: TabInfo, webContents: WebContents): void {
    if (!this.isActive(originOf(tab.url))) return
    const selectors = this.engine.selectorsFor(tab.url)
    if (!selectors.length) return
    const css = selectors.map((selector) => `${selector} { display: none !important; }`).join('\n')
    webContents.insertCSS(css).catch(() => {
      /* navigation may have replaced the document */
    })
  }

  dispose(): void {
    this.flushStats()
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.resolve(false)
    }
    this.pending.clear()
  }

  private isActive(origin: string): boolean {
    if (!origin || !this.deps.store.getSettings().shieldEnabled) return false
    return this.deps.store.getSiteShield(origin)?.enabled ?? true
  }

  private record(origin: string, blocked: number, allowed: number): void {
    const current = this.statsBuffer.get(origin) ?? { blocked: 0, allowed: 0 }
    current.blocked += blocked
    current.allowed += allowed
    this.statsBuffer.set(origin, current)
    if (!this.statsTimer) {
      this.statsTimer = setTimeout(() => this.flushStats(), 600)
    }
  }

  private flushStats(): void {
    if (this.statsTimer) {
      clearTimeout(this.statsTimer)
      this.statsTimer = null
    }
    if (!this.statsBuffer.size) return
    for (const [origin, counts] of this.statsBuffer) {
      this.deps.store.recordShieldRequest(origin, counts.blocked, counts.allowed)
    }
    this.statsBuffer.clear()
    this.deps.onStateChange()
  }
}
