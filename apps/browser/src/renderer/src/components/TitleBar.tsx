import { OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'

export function TitleBar() {
  const snapshot = useOrbit((state) => state.snapshot)
  const t = useT()
  if (!snapshot) return <div className="titlebar" />

  const isMac = snapshot.platform === 'darwin'
  const activeTab = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
  const orbit = snapshot.orbits.find((entry) => entry.id === snapshot.activeOrbitId)

  return (
    <header className={`titlebar ${isMac ? 'is-mac' : ''}`}>
      <div className="titlebar__identity">
        <OrbitMark size={18} />
        <span className="titlebar__wordmark">orbit</span>
        {orbit ? (
          <span className="titlebar__orbit">
            <i className="titlebar__orbit-dot" />
            {orbit.name}
          </span>
        ) : null}
      </div>
      <div className="titlebar__title" aria-live="polite">
        {activeTab?.incognito ? (
          <span className="titlebar__incognito" title={t('tabs.incognitoHint')}>
            <span className="msym" aria-hidden="true">
              visibility_off
            </span>
            {t('tabs.incognito')}
          </span>
        ) : null}
        <span className="titlebar__title-text">{activeTab?.title ?? ''}</span>
      </div>
      {!isMac ? (
        <div className="window-controls">
          <button
            type="button"
            className="window-control"
            aria-label={t('window.minimize')}
            title={t('window.minimize')}
            onClick={() => void window.orbit.window.minimize()}
          >
            <span className="msym">remove</span>
          </button>
          <button
            type="button"
            className="window-control"
            aria-label={snapshot.maximized ? t('window.restore') : t('window.maximize')}
            title={snapshot.maximized ? t('window.restore') : t('window.maximize')}
            onClick={() => void window.orbit.window.toggleMaximize()}
          >
            <span className="msym">{snapshot.maximized ? 'filter_none' : 'crop_square'}</span>
          </button>
          <button
            type="button"
            className="window-control window-control--close"
            aria-label={t('window.close')}
            title={t('window.close')}
            onClick={() => void window.orbit.window.close()}
          >
            <span className="msym">close</span>
          </button>
        </div>
      ) : (
        <div className="titlebar__mac-spacer" />
      )}
    </header>
  )
}
