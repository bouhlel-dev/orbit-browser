import { useEffect, useState } from 'react'
import {
  AI_PROVIDERS,
  AI_PROVIDER_PRESETS,
  DEFAULT_SEARCH_TEMPLATE,
  VISI_CHARACTERS,
  resolveLanguage,
  type AiKeyStatus,
  type AiMode,
  type AiProvider,
  type GlassMode,
  type Language,
  type LanguagePreference,
  type SearchStatus,
  type Settings,
  type ThemePreference,
  type VisiCharacter,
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
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [keyStatus, setKeyStatus] = useState<AiKeyStatus | null>(null)
  const [modelDraft, setModelDraft] = useState('')
  const [endpointDraft, setEndpointDraft] = useState('')
  const [pageInteractionDraft, setPageInteractionDraft] = useState(true)
  const [voiceListeningDraft, setVoiceListeningDraft] = useState(true)
  const [voiceLanguageDraft, setVoiceLanguageDraft] = useState<Settings['aiVoiceLanguage']>('auto')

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
    window.orbit.ai
      .hasApiKey()
      .then((value) => {
        if (!cancelled) setKeyStatus(value)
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
  useEffect(() => {
    if (settings) {
      setModelDraft(settings.aiModel)
      setEndpointDraft(settings.aiEndpoint)
      setPageInteractionDraft(settings.aiPageInteraction)
      setVoiceListeningDraft(settings.aiVoiceListening ?? true)
      setVoiceLanguageDraft(settings.aiVoiceLanguage ?? 'auto')
    }
  }, [
    settings?.aiModel,
    settings?.aiEndpoint,
    settings?.aiProvider,
    settings?.aiPageInteraction,
    settings?.aiVoiceListening,
    settings?.aiVoiceLanguage,
  ])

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

  const commitAiText = (field: 'aiModel' | 'aiEndpoint', value: string) => {
    const trimmed = value.trim()
    if (field === 'aiModel' && trimmed !== settings.aiModel) update({ aiModel: trimmed })
    if (field === 'aiEndpoint' && trimmed !== settings.aiEndpoint) update({ aiEndpoint: trimmed })
  }

  const saveApiKey = () => {
    const value = apiKeyDraft.trim()
    if (!value) return
    void window.orbit.ai.setApiKey(value).then((status) => {
      setKeyStatus(status)
      setApiKeyDraft('')
      notify(t('settings.saved'))
    })
  }

  const clearApiKey = () => {
    void window.orbit.ai.clearApiKey().then((status) => {
      setKeyStatus(status)
      setApiKeyDraft('')
      notify(t('settings.saved'))
    })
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

      <section
        className="settings__section"
        aria-labelledby="settings-ai"
        data-testid="ai-settings"
      >
        <h2 className="settings__title" id="settings-ai">
          {t('settings.ai')}
        </h2>
        <p className="settings__hint">{t('settings.aiHint')}</p>
        <div className="settings__rows">
          <div className="setting-row" data-testid="ai-mode">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.aiMode')}</span>
            </div>
            <div className="setting-row__control">
              <Segmented<AiMode>
                label={t('settings.aiMode')}
                value={settings.aiMode ?? 'demo'}
                onChange={(aiMode) => update({ aiMode })}
                options={[
                  { value: 'demo', label: t('settings.aiMode.demo') },
                  { value: 'byok', label: t('settings.aiMode.byok') },
                ]}
              />
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.aiCharacter')}</span>
            </div>
            <div className="setting-row__control">
              <select
                className="field__input field__input--select"
                value={settings.aiCharacter ?? 'lantern'}
                aria-label={t('settings.aiCharacter')}
                data-testid="ai-character"
                onChange={(event) => update({ aiCharacter: event.target.value as VisiCharacter })}
              >
                {VISI_CHARACTERS.map((figure) => (
                  <option key={figure} value={figure}>
                    {figure.charAt(0).toUpperCase() + figure.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {settings.aiMode === 'byok' ? (
            <>
              <div className="setting-row">
                <div className="setting-row__text">
                  <span className="setting-row__label">{t('settings.aiProvider')}</span>
                </div>
                <div className="setting-row__control">
                  <select
                    className="field__input field__input--select"
                    value={settings.aiProvider ?? 'gemini'}
                    aria-label={t('settings.aiProvider')}
                    data-testid="ai-provider"
                    onChange={(event) => {
                      const provider = event.target.value as AiProvider
                      update({
                        aiProvider: provider,
                        aiModel: AI_PROVIDER_PRESETS[provider].model,
                        aiEndpoint: '',
                      })
                    }}
                  >
                    {AI_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__text">
                  <span className="setting-row__label">{t('settings.aiModel')}</span>
                </div>
                <div className="setting-row__control">
                  <input
                    className="field__input"
                    value={modelDraft}
                    spellCheck={false}
                    aria-label={t('settings.aiModel')}
                    data-testid="ai-model"
                    onChange={(event) => setModelDraft(event.target.value)}
                    onBlur={() => commitAiText('aiModel', modelDraft)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitAiText('aiModel', modelDraft)
                    }}
                  />
                </div>
              </div>

              <div className="setting-row setting-row--stack">
                <div className="setting-row__text">
                  <span className="setting-row__label">{t('settings.aiEndpoint')}</span>
                  <span className="setting-row__hint">{t('settings.aiEndpointHint')}</span>
                </div>
                <div className="settings__template">
                  <input
                    className="field__input"
                    value={endpointDraft}
                    spellCheck={false}
                    placeholder={AI_PROVIDER_PRESETS[settings.aiProvider ?? 'gemini'].endpoint}
                    aria-label={t('settings.aiEndpoint')}
                    data-testid="ai-endpoint"
                    onChange={(event) => setEndpointDraft(event.target.value)}
                    onBlur={() => commitAiText('aiEndpoint', endpointDraft)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitAiText('aiEndpoint', endpointDraft)
                    }}
                  />
                </div>
              </div>

              <div className="setting-row setting-row--stack">
                <div className="setting-row__text">
                  <span className="setting-row__label">{t('settings.aiApiKey')}</span>
                  <span className="setting-row__hint">{t('settings.aiApiKeyHint')}</span>
                  <span className="setting-row__hint" data-testid="ai-key-status">
                    {keyStatus?.available
                      ? t('settings.aiApiKeyStatus', {
                          encryption: keyStatus.encrypted
                            ? t('settings.aiEncrypted')
                            : t('settings.aiEncoded'),
                        })
                      : t('settings.aiApiKeyMissing')}
                  </span>
                </div>
                <div className="settings__template">
                  <input
                    className="field__input"
                    type="password"
                    value={apiKeyDraft}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="AIza…"
                    aria-label={t('settings.aiApiKey')}
                    data-testid="ai-api-key"
                    onChange={(event) => setApiKeyDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') saveApiKey()
                    }}
                  />
                  <button
                    type="button"
                    className="m3-button m3-button--tonal"
                    disabled={!apiKeyDraft.trim()}
                    onClick={saveApiKey}
                  >
                    {t('settings.aiSaveKey')}
                  </button>
                  {keyStatus?.available ? (
                    <button
                      type="button"
                      className="m3-button m3-button--text"
                      onClick={clearApiKey}
                    >
                      {t('settings.aiClearKey')}
                    </button>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.aiPageInteraction')}</span>
              <span className="setting-row__hint">{t('settings.aiPageInteractionHint')}</span>
            </div>
            <div className="setting-row__control">
              <label className="shield-toggle">
                <input
                  type="checkbox"
                  checked={pageInteractionDraft}
                  data-testid="ai-page-interaction"
                  onChange={(event) => {
                    setPageInteractionDraft(event.target.checked)
                    update({ aiPageInteraction: event.target.checked })
                  }}
                />
              </label>
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-row__text">
              <span className="setting-row__label">{t('settings.aiVoiceListening')}</span>
              <span className="setting-row__hint">{t('settings.aiVoiceListeningHint')}</span>
            </div>
            <div className="setting-row__control">
              <label className="shield-toggle">
                <input
                  type="checkbox"
                  checked={voiceListeningDraft}
                  data-testid="ai-voice-listening"
                  onChange={(event) => {
                    setVoiceListeningDraft(event.target.checked)
                    update({ aiVoiceListening: event.target.checked })
                  }}
                />
              </label>
            </div>
          </div>

          {voiceListeningDraft ? (
            <div className="setting-row">
              <div className="setting-row__text">
                <span className="setting-row__label">{t('settings.aiVoiceLanguage')}</span>
              </div>
              <div className="setting-row__control">
                <Segmented<Settings['aiVoiceLanguage']>
                  label={t('settings.aiVoiceLanguage')}
                  value={voiceLanguageDraft}
                  onChange={(aiVoiceLanguage) => {
                    setVoiceLanguageDraft(aiVoiceLanguage)
                    update({ aiVoiceLanguage })
                  }}
                  options={[
                    { value: 'auto', label: t('settings.aiVoiceLanguage.auto') },
                    { value: 'en', label: NATIVE_LANGUAGE.en },
                    { value: 'fr', label: NATIVE_LANGUAGE.fr },
                    { value: 'ja', label: NATIVE_LANGUAGE.ja },
                  ]}
                />
              </div>
            </div>
          ) : null}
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
            <span className="setting-row__hint">
              Updates: GitHub Releases (electron-updater, packaged builds only)
            </span>
          </div>{' '}
        </div>
      </section>
    </div>
  )
}
