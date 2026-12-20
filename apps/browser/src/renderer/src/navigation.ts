import { internalUrl, type InternalPage } from '@orbit/shared'
import { useOrbit } from './state'

export function navigateActiveTo(url: string): void {
  const snapshot = useOrbit.getState().snapshot
  if (!snapshot) return
  const active = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
  if (active) void window.orbit.tabs.navigate(active.id, url)
  else void window.orbit.tabs.create({ url, activate: true })
}

export function openInNewTab(url: string): void {
  void window.orbit.tabs.create({ url, activate: true })
}

/** Open an internal page: reuse an internal tab, otherwise create one. */
export function openInternal(page: InternalPage, params?: Record<string, string>): void {
  const snapshot = useOrbit.getState().snapshot
  if (!snapshot) return
  const url = internalUrl(page, params)
  const active = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
  if (active && active.kind === 'internal') {
    void window.orbit.tabs.navigate(active.id, url)
  } else {
    void window.orbit.tabs.create({ url, activate: true })
  }
}
