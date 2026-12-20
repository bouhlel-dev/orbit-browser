import { useEffect, useState } from 'react'
import {
  DEFAULT_SEARCH_TEMPLATE,
  resolveLanguage,
  type GlassMode,
  type Language,
  type LanguagePreference,
  type SearchStatus,
  type ThemePreference,
  type WindowInfo,
} from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { Segmented } from '../components/ui'

const NATIVE_LANGUAGE: Record<Language, string> = {
  en: 'English',
  fr: 'Français',
  ja: '日本語',
}

export function SettingsPage() {
  const t = useT()
  const snapshot = useOrbit((state) => state.snapshot)
  const notify = useOrbit((state) => state.notify)
  const [info, setInfo] = useState<WindowInfo | null>(null)
  const [searchStatus, setSearchStatus] = useState<SearchStatus | null>(null)
  const [draft, setDraft] = useState('')
  const [customMode, setCustomMode] = useState(false)

  useEffect(() => {
    let cancelled = false
    window.orbit
      .appInfo()
      .then((value) => {
        if (!cancelled) setInfo(value)
      })
      .catch(() => undefined)
    window.orbit.search
      .status()
      .then((value) => {
        if (!cancelled) setSearchStatus(value)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const settings = snapshot?.settings
  useEffect(() => {
    if (settings) setDraft(settings.searchTemplate)
  }, [settings?.searchTemplate])

  const custom = settings ? settings.searchTemplate !== DEFAULT_SEARCH_TEMPLATE : false
  useEffect(() => {
    if (!custom) setCustomMode(false)
  }, [custom])

  if (!snapshot || !settings) return null

  const update = (patch: Parameters<typeof window.orbit.settings.update>[0]) => {
    void window.orbit.settings.update(patch).then(() => notify(t('settings.saved')))
  }

  const systemLanguage = resolveLanguage(info?.locale ?? navigator.language)

  const commitTemplate = () => {
    const value = draft.trim()
    if (!value.includes('%s')) {
      notify(t('settings.templateInvalid'))
      return
    }
    if (value !== settings.searchTemplate) update({ searchTemplate: value })
  }

  return (
    <div className="page settings">
      <header className="page__header">
        <div className="page__heading">
          <span className="page__icon">
            <Icon name="settings" size={22} />
          </span>
          <div>
            <h1 className="page__title">{t('settings.title')}</h1>
            <p className="page__subtitle">{t('settings.subtitle')}</p>
          </div>
        </div>
      </header>

      <section className="settings__section" aria-labelledby="settings-appearance">
        <h2 className="settings__title" id="settings-appearance">
          {t('settings.appearance')}
        </h2>
        <p className="settings__hint">{t('settings.appearanceHint')}</p>
        <div className="settings__rows">
          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.theme')}</span>
            </div>
            <div className="setting-row__control">
              <Segmented<ThemePreference>
                label={t('settings.theme')}
                value={settings.theme}
                onChange={(theme) => update({ theme })}
                options={[
                  { value: 'system', label: t('settings.theme.system') },
                  { value: 'light', label: t('settings.theme.light') },
                  { value: 'dark', label: t('settings.theme.dark') },
                  { value: 'eclipse', label: t('settings.theme.eclipse') },
                ]}
              />
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.glass')}</span>
              <span className="setting-row__hint">{t('settings.glassHint')}</span>
            </div>
            <div className="setting-row__control">
              <Segmented<GlassMode>
                label={t('settings.glass')}
                value={settings.glass ?? 'fog'}
                onChange={(glass) => update({ glass })}
                options={[
                  { value: 'fog', label: t('settings.glass.fog') },
                  { value: 'liquid', label: t('settings.glass.liquid') },
                ]}
              />
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.language')}</span>
              {settings.language === 'system' ? (
                <span className="setting-row__hint">
                  {t('settings.language.system', {
                    language: NATIVE_LANGUAGE[systemLanguage],
                  })}
                </span>
              ) : null}
            </div>
            <div className="setting-row__control">
              <Segmented<LanguagePreference>
                label={t('settings.language')}
                value={settings.language}
                onChange={(language) => update({ language })}
                options={[
                  { value: 'system', label: t('settings.theme.system') },
                  { value: 'en', label: NATIVE_LANGUAGE.en },
                  { value: 'fr', label: NATIVE_LANGUAGE.fr },
                  { value: 'ja', label: NATIVE_LANGUAGE.ja },
                ]}
              />
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.motion')}</span>
              <span className="setting-row__hint">{t('settings.motionHint')}</span>
            </div>
            <div className="setting-row__control">
              <span className="setting-row__badge">
                <Icon name="accessibility_new" size={16} />
                {t('settings.theme.system')}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="settings__section" aria-labelledby="settings-tabs">
        <h2 className="settings__title" id="settings-tabs">
          {t('settings.tabs')}
        </h2>
        <p className="settings__hint">{t('settings.tabsHint')}</p>
        <div className="settings__rows">
          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.tabLayout')}</span>
            </div>
            <div className="setting-row__control">
              <Segmented<'vertical' | 'horizontal'>
                label={t('settings.tabLayout')}
                value={settings.tabLayout}
                onChange={(tabLayout) => update({ tabLayout })}
                options={[
                  { value: 'vertical', label: t('settings.tabLayout.vertical') },
                  { value: 'horizontal', label: t('settings.tabLayout.horizontal') },
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="settings__section" aria-labelledby="settings-search">
        <h2 className="settings__title" id="settings-search">
          {t('settings.search')}
        </h2>
        <div className="settings__rows">
          <div className="setting-row setting-row--stack">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.searchEngine')}</span>
            </div>
            <Segmented<'orbit' | 'custom'>
              label={t('settings.searchEngine')}
              value={customMode ? 'custom' : 'orbit'}
              onChange={(engine) => {
                setCustomMode(engine === 'custom')
                if (engine === 'orbit') update({ searchTemplate: DEFAULT_SEARCH_TEMPLATE })
              }}
              options={[
                { value: 'orbit', label: t('settings.searchEngine.orbit') },
                { value: 'custom', label: t('settings.searchEngine.custom') },
              ]}
            />
          </div>

          {customMode ? (
            <div className="setting-row setting-row--stack">
              <div className="setting-row__text">
                <span className="setting-row__label">{t('settings.searchTemplate')}</span>
                <span className="setting-row__hint">{t('settings.searchCustomHint')}</span>
              </div>
              <div className="settings__template">
                <input
                  className="field__input"
                  value={draft}
                  spellCheck={false}
                  placeholder="https://duckduckgo.com/?q=%s"
                  aria-label={t('settings.searchTemplate')}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commitTemplate()
                  }}
                  onBlur={commitTemplate}
                />
                <button
                  type="button"
                  className="m3-button m3-button--tonal"
                  onClick={commitTemplate}
                >
                  {t('settings.save')}
                </button>
              </div>
              <p className="setting-row__hint">{t('settings.searchTemplateHint')}</p>
            </div>
          ) : (
            <div className="setting-row setting-row--stack">
              <div className="settings__orbit-card">
                <span className="settings__orbit-mark">
                  <OrbitMark size={26} />
                </span>
                <div>
                  <strong>{t('settings.searchEngine.orbit')}</strong>
                  <p>{t('settings.searchOrbitHint')}</p>
                </div>
                <span className="settings__orbit-state">{t('search.comingSoon')}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="settings__section" aria-labelledby="settings-shield">
        <h2 className="settings__title" id="settings-shield">
          {t('shield.title')}
        </h2>
        <p className="settings__hint">{t('shield.note')}</p>
        <div className="settings__rows">
          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('shield.enabled')}</span>
              <span className="setting-row__hint">{t('shield.rules', { count: '�' })}</span>
            </div>
            <div className="setting-row__control">
              <label className="shield-toggle">
                <input
                  type="checkbox"
                  checked={settings.shieldEnabled ?? true}
                  onChange={(e) => update({ shieldEnabled: e.target.checked })}
                />
              </label>
            </div>
          </div>
        </div>
      </section>

      <section className="settings__section" aria-labelledby="settings-about">
        <h2 className="settings__title" id="settings-about">
          {t('settings.about')}
        </h2>
        <div className="settings__rows">
          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('app.name')}</span>
              <span className="setting-row__hint">
                {t('settings.version', { version: info?.version ?? '0.1.0' })}
              </span>
            </div>
            <div className="setting-row__control">
              <OrbitMark size={28} />
            </div>
          </div>
          <div className="setting-row setting-row--stack">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.profilePath')}</span>
              <span className="setting-row__hint">{t('settings.profilePathHint')}</span>
            </div>
            <code className="settings__path">{info?.userDataPath ?? '—'}</code>
          </div>
          <div className="setting-row setting-row--stack">
            <div className="setting-row__text">
              <span className="setting-row__label">Search index</span>
              <span className="setting-row__hint">
                {searchStatus
                  ? `Local ${searchStatus.local.documents} docs · Web ${searchStatus.web.available ? `${searchStatus.web.docs ?? 0} docs / ${searchStatus.web.queued ?? 0} queued` : 'offline'}`
                  : 'Status unavailable'}
              </span>
            </div>
            <span className="setting-row__hint">Updates: GitHub Releases (electron-updater, packaged builds only)</span>
          </div>        </div>
      </section>
    </div>
  )
}
