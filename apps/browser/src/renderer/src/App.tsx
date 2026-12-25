import { useEffect, useRef, useState } from 'react'
import { createTranslator, parseInternalUrl, type InternalPage } from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useLanguage } from './state'
import { useAccent, useApplyAppearance } from './theme'
import { useChromeShortcuts } from './shortcuts'
import { activeTabOf } from './state'
import { TitleBar } from './components/TitleBar'
import { OrbitRail } from './components/OrbitRail'
import { TabStrip } from './components/TabStrip'
import { Toolbar } from './components/Toolbar'
import { JumpPalette } from './components/JumpPalette'
import { AssistantPanel } from './components/AssistantPanel'
import { AssistantVoiceListener } from './components/AssistantVoiceListener'
import { PermissionPrompt } from './components/ShieldPanel'
import { HomePage } from './pages/Home'
import { HistoryPage } from './pages/History'
import { BookmarksPage } from './pages/Bookmarks'
import { SettingsPage } from './pages/Settings'
import { SearchPage } from './pages/Search'
import { useT } from './state'

export function App() {
  const t = useT()
  const language = useLanguage()
  const snapshot = useOrbit((state) => state.snapshot)
  const setSnapshot = useOrbit((state) => state.setSnapshot)
  const toast = useOrbit((state) => state.toast)
  const dismissToast = useOrbit((state) => state.dismissToast)
  const overlayCount = useOrbit((state) => state.overlayCount)
  const jumpOpen = useOrbit((state) => state.jumpOpen)
  const focusOmnibox = useOrbit((state) => state.focusOmnibox)
  const openJump = useOrbit((state) => state.openJump)
  const assistantOpen = useOrbit((state) => state.assistantOpen)
  const toggleAssistant = useOrbit((state) => state.toggleAssistant)

  useApplyAppearance()
  useChromeShortcuts()
  const accent = useAccent()

  const contentRef = useRef<HTMLDivElement>(null)
  const previousOrbit = useRef<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  // --- Bridge bootstrap ---------------------------------------------------
  useEffect(() => {
    let alive = true
    window.orbit
      .getState()
      .then((value) => {
        if (alive) setSnapshot(value)
      })
      .catch(() => undefined)

    const offState = window.orbit.onState((value) => setSnapshot(value))
    const offCommand = window.orbit.onCommand(({ name }) => {
      if (name === 'focus-omnibox') focusOmnibox()
      else if (name === 'jump') openJump()
      else if (name === 'toggle-assistant') toggleAssistant()
    })
    return () => {
      alive = false
      offState()
      offCommand()
    }
  }, [setSnapshot, focusOmnibox, openJump, toggleAssistant])

  // --- Accent variables ---------------------------------------------------
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--orbit-accent', accent.accent)
    root.style.setProperty('--orbit-accent-container', accent.container)
    root.style.setProperty('--orbit-on-accent', accent.onAccent)
    root.style.setProperty('--orbit-on-container', accent.onContainer)
    root.style.setProperty('--orbit-wash', accent.wash)
  }, [accent])

  // --- Native content bounds ---------------------------------------------
  useEffect(() => {
    const node = contentRef.current
    if (!node) return
    const report = () => {
      const rect = node.getBoundingClientRect()
      void window.orbit.layout.setBounds({
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(node)
    window.addEventListener('resize', report)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [])

  const activeTab = activeTabOf(snapshot)
  const internalPage: InternalPage | null =
    activeTab?.kind === 'internal' ? (parseInternalUrl(activeTab.url)?.page ?? null) : null
  const showWebView = Boolean(
    activeTab &&
    activeTab.kind === 'web' &&
    !activeTab.crashed &&
    !activeTab.error &&
    overlayCount === 0 &&
    !jumpOpen,
  )

  useEffect(() => {
    void window.orbit.layout.setVisible(showWebView)
  }, [showWebView])

  // --- Workspace announcements -------------------------------------------
  useEffect(() => {
    const id = snapshot?.activeOrbitId ?? null
    if (previousOrbit.current && id && previousOrbit.current !== id) {
      const orbit = snapshot?.orbits.find((entry) => entry.id === id)
      if (orbit) {
        const translate = createTranslator(language)
        setAnnouncement(translate('rail.switchAnnounce', { name: orbit.name }))
      }
    }
    previousOrbit.current = id
  }, [snapshot, language])

  const layout = snapshot?.settings.tabLayout ?? 'vertical'

  return (
    <div className="shell" data-layout={layout}>
      <TitleBar />
      <div className="shell__body">
        <OrbitRail />
        <div className="workspace">
          {layout === 'horizontal' ? <TabStrip orientation="horizontal" /> : null}
          <Toolbar />
          <div className="workspace__main">
            {layout === 'vertical' ? <TabStrip orientation="vertical" /> : null}
            <main className="content" ref={contentRef}>
              {!snapshot ? (
                <div className="splash">
                  <OrbitMark size={52} />
                  <span className="splash__label">{t('common.loading')}</span>
                </div>
              ) : internalPage ? (
                <InternalRoute page={internalPage} />
              ) : activeTab && (activeTab.crashed || activeTab.error) ? (
                <div className="error-panel">
                  <span className="error-panel__mark">
                    <Icon name="cloud_off" size={28} />
                  </span>
                  <h1>{t('error.title')}</h1>
                  <p>{t('error.body', { message: activeTab.error ?? t('tabs.crashed') })}</p>
                  <div className="error-panel__actions">
                    <button
                      type="button"
                      className="m3-button m3-button--filled"
                      onClick={() => void window.orbit.tabs.reload(activeTab.id)}
                    >
                      <Icon name="refresh" size={18} />
                      {t('common.retry')}
                    </button>
                    <button
                      type="button"
                      className="m3-button m3-button--text"
                      onClick={() => void window.orbit.tabs.navigate(activeTab.id, 'orbit://home')}
                    >
                      {t('nav.home')}
                    </button>
                  </div>
                </div>
              ) : activeTab?.kind === 'web' ? (
                <div className="content__blank" aria-hidden="true" />
              ) : (
                <div className="empty-state empty-state--page">
                  <OrbitMark size={52} />
                  <p>{t('tabs.empty')}</p>
                  <button
                    type="button"
                    className="m3-button m3-button--tonal"
                    onClick={() => void window.orbit.tabs.create({ activate: true })}
                  >
                    {t('tabs.new')}
                  </button>
                </div>
              )}
            </main>
            {assistantOpen ? <AssistantPanel /> : null}
          </div>
        </div>
      </div>

      {toast ? (
        <button
          key={toast.id}
          type="button"
          className="toast"
          onClick={() => dismissToast(toast.id)}
        >
          <Icon name="check_circle" size={18} />
          <span>{toast.message}</span>
        </button>
      ) : null}

      <PermissionPrompt />
      <JumpPalette />
      <AssistantVoiceListener />

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  )
}

function InternalRoute({ page }: { page: InternalPage }) {
  switch (page) {
    case 'history':
      return <HistoryPage />
    case 'bookmarks':
      return <BookmarksPage />
    case 'settings':
      return <SettingsPage />
    case 'search':
      return <SearchPage />
    case 'home':
    default:
      return <HomePage />
  }
}
