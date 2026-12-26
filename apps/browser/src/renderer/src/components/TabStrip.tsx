import { useState, type CSSProperties, type MouseEvent } from 'react'
import { accentRoles } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { displayTitle } from '../lib/format'
import { SiteIcon } from './SiteIcon'
import { ContextMenu, type MenuItem } from './ui'
import { useOrbitAccent, useThemeMode } from '../theme'

export function TabStrip({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  const snapshot = useOrbit((state) => state.snapshot)
  const t = useT()
  const mode = useThemeMode()
  const [menu, setMenu] = useState<{ x: number; y: number; tabId: string } | null>(null)
  const orbit = snapshot?.orbits.find((entry) => entry.id === snapshot.activeOrbitId)
  const accent = useOrbitAccent(orbit?.seed ?? '#5B4BD6', mode)
  if (!snapshot) return null

  const tabs = snapshot.tabs.filter((tab) => tab.orbitId === snapshot.activeOrbitId)

  const newTab = () => {
    void window.orbit.tabs.create({ activate: true })
  }
  const newIncognitoTab = () => {
    void window.orbit.tabs.create({ activate: true, incognito: true })
  }

  const openMenu = (event: MouseEvent, tabId: string) => {
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, tabId })
  }

  const tab = menu ? snapshot.tabs.find((entry) => entry.id === menu.tabId) : null
  const items: MenuItem[] = tab
    ? [
        {
          icon: tab.pinned ? 'keep_off' : 'keep',
          label: tab.pinned ? t('tabs.unpin') : t('tabs.pin'),
          onSelect: () => {
            void window.orbit.tabs.pin(tab.id, !tab.pinned)
            setMenu(null)
          },
        },
        {
          icon: 'close',
          label: t('tabs.close'),
          danger: true,
          onSelect: () => {
            void window.orbit.tabs.close(tab.id)
            setMenu(null)
          },
        },
        ...snapshot.orbits
          .filter((target) => target.id !== tab.orbitId)
          .map((target, index) => ({
            label: `${target.name}`,
            swatch: accentRoles(target.seed, mode).accent,
            separatorBefore: index === 0,
            onSelect: () => {
              void window.orbit.tabs.moveToOrbit(tab.id, target.id)
              setMenu(null)
            },
          })),
      ]
    : []

  return (
    <section
      className={`tabstrip tabstrip--${orientation}`}
      aria-label={t('tabs.label')}
      style={{ '--tabstrip-accent': accent.accent } as CSSProperties}
    >
      {orientation === 'vertical' ? (
        <header className="tabstrip__header">
          <span className="tabstrip__label">
            {orbit?.name ?? t('tabs.label')}
            <span className="tabstrip__count">{tabs.length}</span>
          </span>
          <div className="tabstrip__header-actions">
            <button
              type="button"
              className="m3-icon-button tabstrip__add"
              aria-label={t('tabs.newIncognito')}
              title={t('tabs.newIncognito')}
              onClick={newIncognitoTab}
            >
              <span className="msym">visibility_off</span>
            </button>
            <button
              type="button"
              className="m3-icon-button tabstrip__add"
              aria-label={t('tabs.new')}
              title={t('tabs.new')}
              onClick={newTab}
            >
              <span className="msym">add</span>
            </button>
          </div>
        </header>
      ) : null}

      <div className="tabstrip__list" role="tablist" aria-orientation={orientation}>
        {tabs.map((tab) => {
          const active = tab.id === snapshot.activeTabId
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              className={`tab ${active ? 'is-active' : ''} ${tab.pinned ? 'is-pinned' : ''} ${tab.incognito ? 'is-incognito' : ''}`}
              title={displayTitle(tab, t)}
              onClick={() => void window.orbit.tabs.activate(tab.id)}
              onContextMenu={(event) => openMenu(event, tab.id)}
              onAuxClick={(event) => {
                if (event.button === 1) void window.orbit.tabs.close(tab.id)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  void window.orbit.tabs.activate(tab.id)
                  return
                }
                const forward = orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight'
                const backward = orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft'
                if (
                  event.key !== forward &&
                  event.key !== backward &&
                  event.key !== 'Home' &&
                  event.key !== 'End'
                ) {
                  return
                }
                event.preventDefault()
                if (tabs.length === 0) return
                let index = tabs.indexOf(tab)
                if (event.key === 'Home') index = 0
                else if (event.key === 'End') index = tabs.length - 1
                else index = (index + (event.key === forward ? 1 : -1) + tabs.length) % tabs.length
                const next = tabs[index]
                if (!next) return
                const list = event.currentTarget.parentElement
                const nodes = list
                  ? Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'))
                  : []
                if (next.id !== tab.id) void window.orbit.tabs.activate(next.id)
                nodes[index]?.focus()
              }}
            >
              {tab.pinned ? <span className="msym tab__pin">keep</span> : null}
              <SiteIcon url={tab.url} faviconUrl={tab.faviconUrl} size={16} loading={tab.loading} />
              <span className="tab__title">{displayTitle(tab, t)}</span>
              {tab.incognito ? (
                <span className="msym tab__state tab__state--incognito" title={t('tabs.incognito')}>
                  visibility_off
                </span>
              ) : null}
              {tab.crashed ? <span className="msym tab__state">error</span> : null}
              <button
                type="button"
                className="tab__close"
                aria-label={t('tabs.close')}
                title={t('tabs.close')}
                onClick={(event) => {
                  event.stopPropagation()
                  void window.orbit.tabs.close(tab.id)
                }}
              >
                <span className="msym">close</span>
              </button>
            </div>
          )
        })}
        {orientation === 'horizontal' ? (
          <>
            <button
              type="button"
              className="m3-icon-button tabstrip__add tabstrip__add--horizontal"
              aria-label={t('tabs.newIncognito')}
              title={t('tabs.newIncognito')}
              onClick={newIncognitoTab}
            >
              <span className="msym">visibility_off</span>
            </button>
            <button
              type="button"
              className="m3-icon-button tabstrip__add tabstrip__add--horizontal"
              aria-label={t('tabs.new')}
              title={t('tabs.new')}
              onClick={newTab}
            >
              <span className="msym">add</span>
            </button>
          </>
        ) : null}
      </div>

      {orientation === 'vertical' && tabs.length === 0 ? (
        <p className="tabstrip__empty">{t('tabs.empty')}</p>
      ) : null}

      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />
      ) : null}
    </section>
  )
}
