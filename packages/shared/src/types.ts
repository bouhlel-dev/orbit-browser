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
  incognito?: boolean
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

/** Offline deterministic interpreter vs. an OpenAI-compatible provider. */
export type AiMode = 'demo' | 'byok'
export type AiProvider = 'gemini' | 'openai' | 'openrouter' | 'ollama' | 'custom'
export const AI_PROVIDERS = ['gemini', 'openai', 'openrouter', 'ollama', 'custom'] as const

/** The seven designed visi-react figures. */
export const VISI_CHARACTERS = [
  'lantern',
  'visitor',
  'keeper',
  'sprout',
  'sentinel',
  'flame',
  'warden',
] as const
export type VisiCharacter = (typeof VISI_CHARACTERS)[number]

export interface AiProviderPreset {
  endpoint: string
  model: string
}

/** OpenAI-compatible Chat Completions endpoints. Gemini exposes one natively. */
export const AI_PROVIDER_PRESETS: Record<AiProvider, AiProviderPreset> = {
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-2.5-flash',
  },
  openai: {
    endpoint: 'https://api.openai.com/v1/',
    model: 'gpt-4o-mini',
  },
  openrouter: {
    endpoint: 'https://openrouter.ai/api/v1/',
    model: 'google/gemini-2.5-flash',
  },
  ollama: {
    endpoint: 'http://127.0.0.1:11434/v1/',
    model: 'llama3.2',
  },
  custom: {
    endpoint: '',
    model: '',
  },
}

export interface Settings {
  theme: ThemePreference
  language: LanguagePreference
  tabLayout: TabLayout
  searchTemplate: string
  showBookmarksBar: boolean
  glass: GlassMode
  /** Master switch for the local ad/tracker engine. */
  shieldEnabled: boolean
  /** Offline demo mode or bring-your-own-key model. */
  aiMode: AiMode
  aiProvider: AiProvider
  aiModel: string
  /** Empty uses the provider preset endpoint. */
  aiEndpoint: string
  aiCharacter: VisiCharacter
  /** Allows the assistant to read page text and click/type/scroll. */
  aiPageInteraction: boolean
  /** Continuously listen for voice instructions and send them to the assistant. */
  aiVoiceListening: boolean
  /** Speech recognition language; 'auto' follows the UI language. */
  aiVoiceLanguage: 'auto' | 'en' | 'fr' | 'ja'
}

/** A visible assistant turn. Never contains credentials. */
export interface AiMessage {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'error'
  content: string
  /** Short label of the browser action performed, shown as a chip. */
  action?: string
  timestamp: number
}

export type AiStatus = 'idle' | 'listening' | 'thinking' | 'acting' | 'replying' | 'error'
export type AiActivity = 'idle' | 'listening' | 'thinking' | 'speaking' | 'working'

export type AiEvent =
  | { type: 'status'; status: AiStatus }
  | { type: 'activity'; activity: AiActivity }
  | { type: 'message'; message: AiMessage }
  | { type: 'expression'; args: unknown }
  | { type: 'done' }

export interface AiKeyStatus {
  available: boolean
  encrypted: boolean
}

/** Result of transcribing one voice utterance. Never contains credentials. */
export interface AiTranscription {
  text: string
  source: 'gemini' | 'openai' | 'windows'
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
  aiMode: 'demo',
  aiProvider: 'gemini',
  aiModel: AI_PROVIDER_PRESETS.gemini.model,
  aiEndpoint: '',
  aiCharacter: 'lantern',
  aiPageInteraction: true,
  aiVoiceListening: true,
  aiVoiceLanguage: 'auto',
}

/** Resolve the Chat Completions URL for a provider and optional custom endpoint. */
export function resolveChatCompletionsUrl(endpoint: string): string {
  const base = endpoint.trim().replace(/\/+$/, '')
  if (!base) throw new Error('An API endpoint is required')
  if (base.endsWith('/chat/completions')) return base
  return `${base}/chat/completions`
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
