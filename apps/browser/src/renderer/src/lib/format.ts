import {
  hostOf,
  parseInternalUrl,
  type HistoryEntry,
  type TabInfo,
  type Translate,
} from '@orbit/shared'

export function displayTitle(tab: TabInfo | null | undefined, t: Translate): string {
  if (!tab) return ''
  if (tab.kind === 'internal') {
    const parsed = parseInternalUrl(tab.url)
    switch (parsed?.page) {
      case 'home':
        return t('nav.home')
      case 'history':
        return t('history.title')
      case 'bookmarks':
        return t('bookmarks.title')
      case 'settings':
        return t('settings.title')
      case 'search':
        return t('search.title')
      default:
        return 'Orbit'
    }
  }
  if (tab.title && tab.title !== 'New tab') return tab.title
  return hostOf(tab.url) || tab.url
}

export interface HistoryGroup {
  key: 'today' | 'yesterday' | 'older'
  label: string
  entries: HistoryEntry[]
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function groupHistory(entries: HistoryEntry[], t: Translate): HistoryGroup[] {
  const today = startOfDay(Date.now())
  const yesterday = today - 86_400_000
  const groups: HistoryGroup[] = [
    { key: 'today', label: t('history.today'), entries: [] },
    { key: 'yesterday', label: t('history.yesterday'), entries: [] },
    { key: 'older', label: t('history.older'), entries: [] },
  ]
  for (const entry of entries) {
    if (entry.visitedAt >= today) groups[0]!.entries.push(entry)
    else if (entry.visitedAt >= yesterday) groups[1]!.entries.push(entry)
    else groups[2]!.entries.push(entry)
  }
  return groups.filter((group) => group.entries.length > 0)
}

export function groupLabel(timestamp: number, t: Translate): string {
  const today = startOfDay(Date.now())
  if (timestamp >= today) return t('history.today')
  if (timestamp >= today - 86_400_000) return t('history.yesterday')
  return t('history.older')
}
