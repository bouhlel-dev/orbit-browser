/** Domain types shared by the main process, preload bridge and renderer. */

export type TabKind = 'web' | 'internal'

export interface TabInfo {
  id: string
  orbitId: string
  kind: TabKind
  url: string
  title: string
  faviconUrl?: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  pinned: boolean
  crashed?: boolean
  /** Human-readable load failure, shown on the tab + page chrome. */
  error?: string
  audible?: boolean
}

export interface OrbitInfo {
  id: string
  name: string
  accentId: string
  seed: string
  position: number
}

export interface HistoryEntry {
  id: number
  url: string
  title: string
  visitedAt: number
  visitCount?: number
}

export interface BookmarkEntry {
  id: number
  url: string
  title: string
  createdAt: number
}

export type TabLayout = 'vertical' | 'horizontal'
export type ThemePreference = 'system' | 'light' | 'dark' | 'eclipse'
export type LanguagePreference = 'system' | 'en' | 'fr' | 'ja'
export type GlassMode = 'fog' | 'liquid'
export type ShieldPermissionDecision = 'allow' | 'deny' | 'ask'

export interface Settings {
  theme: ThemePreference
  language: LanguagePreference
  tabLayout: TabLayout
  searchTemplate: string
  showBookmarksBar: boolean
  glass: GlassMode
  /** Master switch for the local ad/tracker engine. */
  shieldEnabled: boolean
}

/** Per-site Shield state. `enabled: false` disables filtering for the origin. */
export interface SiteShieldRule {
  origin: string
  enabled: boolean
  updatedAt: number
}

export interface ShieldStats {
  origin: string
  blocked: number
  allowed: number
  updatedAt: number
}

export interface SitePermissionRule {
  origin: string
  permission: string
  decision: Exclude<ShieldPermissionDecision, 'ask'>
  updatedAt: number
}

/** A permission request surfaced to the renderer for a user decision. */
export interface PermissionRequest {
  id: string
  tabId: string
  origin: string
  permission: string
}

export interface FilterListStatus {
  id: string
  name: string
  description: string
  enabled: boolean
  ruleCount: number
}

export interface ShieldStatus {
  enabled: boolean
  origin: string
  siteEnabled: boolean
  blocked: number
  allowed: number
  ruleCount: number
  lists: FilterListStatus[]
  permissions: SitePermissionRule[]
}


export const DEFAULT_SEARCH_TEMPLATE = 'orbit://search?q=%s'

export const defaultSettings: Settings = {
  theme: 'system',
  language: 'system',
  tabLayout: 'vertical',
  searchTemplate: DEFAULT_SEARCH_TEMPLATE,
  showBookmarksBar: false,
  glass: 'fog',
  shieldEnabled: true,
}

export interface BrowserSnapshot {
  tabs: TabInfo[]
  activeTabId: string | null
  orbits: OrbitInfo[]
  activeOrbitId: string
  settings: Settings
  maximized: boolean
  platform: string
  /** Lifetime blocked requests for the active Orbit, shown on the Shield badge. */
  shieldBlocked: number
}


export interface Suggestion {
  id: string
  kind: 'search' | 'history' | 'bookmark' | 'tab' | 'url'
  title: string
  url: string
  /** Secondary line shown under the title. */
  subtitle?: string
  score: number
  faviconUrl?: string
}

export interface WindowInfo {
  version: string
  platform: string
  locale: string
  userDataPath: string
}

export interface SearchStatus {
  local: { documents: number }
  web: { available: boolean; docs?: number; queued?: number; endpoint: string }
}
