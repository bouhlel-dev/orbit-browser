import { DEFAULT_ENABLED_LISTS, FILTER_LISTS } from './lists'
import { parseCosmeticSelectors, parseFilterLine } from './parse'
import type { CompiledRule, CosmeticSelector, FilterListMeta, MatchResult } from './types'

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function registrable(host: string): string {
  if (!host) return ''
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return host
  const labels = host.split('.')
  return labels.length >= 2 ? labels.slice(-2).join('.') : host
}

function hostMatches(host: string, value: string): boolean {
  if (!value) return false
  return host === value || host.endsWith(`.${value}`) || registrable(host) === value
}

function normalizeType(type: string): string {
  const lower = type.toLowerCase()
  if (lower === 'css') return 'stylesheet'
  if (lower === 'img') return 'image'
  if (lower === 'xmlhttprequest') return 'xhr'
  if (lower === 'ws') return 'websocket'
  return lower
}

export interface AdblockEngine {
  readonly lists: FilterListMeta[]
  ruleCount: number
  enabledLists: Set<string>
  setEnabledLists(ids: Iterable<string>): void
  shouldBlock(url: string, resourceType?: string, sourceUrl?: string): MatchResult
  selectorsFor(url: string): string[]
}

export function createAdblockEngine(initialEnabled: Iterable<string> = DEFAULT_ENABLED_LISTS): AdblockEngine {
  const enabled = new Set(initialEnabled)
  const rules: CompiledRule[] = []
  const cosmetic: CosmeticSelector[] = []

  for (const list of FILTER_LISTS) {
    for (const raw of list.rules) {
      const rule = parseFilterLine(raw, list.id)
      if (rule) rules.push(rule)
      cosmetic.push(...parseCosmeticSelectors([raw], list.id))
    }
  }

  const lists: FilterListMeta[] = FILTER_LISTS.map((list) => ({
    id: list.id,
    name: list.name,
    description: list.description,
    ruleCount: list.rules.filter(
      (raw) => raw.trim() && !raw.trim().startsWith('!') && !raw.includes('##'),
    ).length,
  }))

  const engine: AdblockEngine = {
    lists,
    ruleCount: rules.length,
    enabledLists: enabled,
    setEnabledLists(ids) {
      engine.enabledLists = new Set(ids)
    },
    shouldBlock(url, resourceType = 'other', sourceUrl) {
      if (!/^https?:\/\//i.test(url)) return { blocked: false }
      const type = normalizeType(resourceType)
      const targetHost = hostOf(url)
      const sourceHost = hostOf(sourceUrl ?? '')
      const thirdParty = Boolean(sourceHost && registrable(sourceHost) !== registrable(targetHost))

      let blocker: CompiledRule | undefined
      for (const rule of rules) {
        if (!engine.enabledLists.has(rule.listId)) continue
        if (rule.includeDomains && sourceHost && !rule.includeDomains.some((d) => hostMatches(sourceHost, d))) {
          continue
        }
        if (rule.excludeDomains && sourceHost && rule.excludeDomains.some((d) => hostMatches(sourceHost, d))) {
          continue
        }
        if (rule.thirdParty && !thirdParty) continue
        if (rule.resourceTypes && !rule.resourceTypes.has(type)) continue
        if (rule.excludedResourceTypes?.has(type)) continue
        if (!rule.pattern.test(url)) continue

        if (rule.exception) return { blocked: false, rule: rule.raw, listId: rule.listId }
        blocker ??= rule
      }
      return blocker
        ? { blocked: true, rule: blocker.raw, listId: blocker.listId }
        : { blocked: false }
    },
    selectorsFor(url) {
      const host = hostOf(url)
      const seen = new Set<string>()
      const out: string[] = []
      for (const item of cosmetic) {
        if (!engine.enabledLists.has(item.listId)) continue
        if (item.host && !hostMatches(host, item.host)) continue
        if (seen.has(item.selector)) continue
        seen.add(item.selector)
        out.push(item.selector)
      }
      return out
    },
  }

  return engine
}
