import { useEffect, useState } from 'react'
import { internalUrl, parseInternalUrl, type SearchStatus, type Suggestion } from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { navigateActiveTo } from '../navigation'
import { SiteIcon } from '../components/SiteIcon'

interface Provider {
  name: string
  template: string
  hint: string
}

const PROVIDERS: Provider[] = [
  { name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s', hint: 'duckduckgo.com' },
  {
    name: 'Brave Search',
    template: 'https://search.brave.com/search?q=%s',
    hint: 'search.brave.com',
  },
  {
    name: 'Wikipedia',
    template: 'https://en.wikipedia.org/w/index.php?search=%s',
    hint: 'wikipedia.org',
  },
  { name: 'GitHub', template: 'https://github.com/search?q=%s', hint: 'github.com' },
  {
    name: 'MDN',
    template: 'https://developer.mozilla.org/en-US/search?q=%s',
    hint: 'developer.mozilla.org',
  },
  {
    name: 'YouTube',
    template: 'https://www.youtube.com/results?search_query=%s',
    hint: 'youtube.com',
  },
]

export function SearchPage() {
  const t = useT()
  const snapshot = useOrbit((state) => state.snapshot)
  const active = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
  const parsed = active?.kind === 'internal' ? parseInternalUrl(active.url) : null
  const query = parsed?.page === 'search' ? (parsed.query.get('q') ?? '') : ''

  const [value, setValue] = useState(query)
  const [localResults, setLocalResults] = useState<Suggestion[]>([])
  const [webResults, setWebResults] = useState<Suggestion[]>([])
  const [webAvailable, setWebAvailable] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [indexStatus, setIndexStatus] = useState<SearchStatus | null>(null)

  useEffect(() => setValue(query), [query])

  useEffect(() => {
    let cancelled = false
    window.orbit.search
      .status()
      .then((status) => {
        if (!cancelled) setIndexStatus(status)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [query])

  useEffect(() => {
    let cancelled = false
    if (!query.trim()) {
      setLocalResults([])
      setWebResults([])
      setWebAvailable(null)
      return
    }
    setLoading(true)
    Promise.allSettled([window.orbit.search.local(query, 12), window.orbit.search.web(query, 8)])
      .then(([local, web]) => {
        if (cancelled) return
        setLocalResults(local.status === 'fulfilled' ? local.value : [])
        if (web.status === 'fulfilled') {
          setWebResults(web.value.results)
          setWebAvailable(web.value.available)
        } else {
          setWebResults([])
          setWebAvailable(false)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [query])

  const submit = (next: string) => {
    const trimmed = next.trim()
    if (!trimmed) return
    navigateActiveTo(internalUrl('search', { q: trimmed }))
  }

  const openProvider = (provider: Provider) => {
    if (!query) return
    navigateActiveTo(provider.template.replace('%s', encodeURIComponent(query)))
  }

  return (
    <div className="page search-page">
      <div className="search-page__inner">
        <header className="search-page__hero">
          <span className="search-page__ring" aria-hidden="true">
            <span className="search-page__ring-line" />
            <OrbitMark size={46} />
            <span className="search-page__satellite" />
          </span>
          <h1 className="search-page__title">{t('search.title')}</h1>
          <p className="search-page__tagline">{t('home.subtitle')}</p>
        </header>

        <form
          className="search-page__form"
          onSubmit={(event) => {
            event.preventDefault()
            submit(value)
          }}
        >
          <Icon name="search" size={20} />
          <input
            className="search-page__input"
            type="search"
            value={value}
            autoFocus
            spellCheck={false}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            onChange={(event) => setValue(event.target.value)}
          />
          <button type="submit" className="search-page__submit" aria-label={t('search.title')}>
            <Icon name="arrow_forward" size={18} />
          </button>
        </form>

        {query ? (
          <section className="search-page__status" aria-live="polite">
            <span className="search-page__status-mark">
              <OrbitMark size={28} />
            </span>
            <div>
              <h2 className="search-page__results-title">{t('search.resultsFor', { query })}</h2>
              <p className="search-page__results-body">
                <strong>{t('search.localResults')}</strong>{' '}
                {loading ? t('search.searching') : t('search.localResultsBody')}
              </p>
              {indexStatus ? (
                <p className="search-page__results-body">
                  {t('search.indexStatus', {
                    local: String(indexStatus.local.documents),
                    web: indexStatus.web.available
                      ? `${indexStatus.web.docs ?? 0} docs / ${indexStatus.web.queued ?? 0} queued`
                      : 'offline',
                  })}
                </p>
              ) : null}
            </div>
          </section>
        ) : (
          <>
            <p className="search-page__tip">{t('search.localResultsBody')}</p>
            {indexStatus ? (
              <p className="search-page__tip">
                {t('search.indexStatus', {
                  local: String(indexStatus.local.documents),
                  web: indexStatus.web.available
                    ? `${indexStatus.web.docs ?? 0} docs / ${indexStatus.web.queued ?? 0} queued`
                    : 'offline',
                })}
              </p>
            ) : null}
          </>
        )}

        {query && localResults.length > 0 ? (
          <section className="search-page__local" aria-label={t('search.localResults')}>
            <h2 className="search-page__providers-title">{t('search.localResults')}</h2>
            <div className="search-page__local-list">
              {localResults.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  className="search-result"
                  onClick={() => navigateActiveTo(result.url)}
                >
                  <span className="search-result__icon">
                    <SiteIcon url={result.url} size={18} />
                  </span>
                  <span className="search-result__text">
                    <span className="search-result__title">{result.title}</span>
                    <span className="search-result__url">{result.subtitle || result.url}</span>
                  </span>
                  <span className="search-result__kind">{kindLabel(result.kind, t)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : query && !loading ? (
          <p className="search-page__empty">{t('search.noLocalResults')}</p>
        ) : null}

        {query ? (
          <section className="search-page__local" aria-label={t('search.webResults')}>
            <h2 className="search-page__providers-title">{t('search.webResults')}</h2>
            {webResults.length > 0 ? (
              <div className="search-page__local-list">
                {webResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    className="search-result"
                    onClick={() => navigateActiveTo(result.url)}
                  >
                    <span className="search-result__icon">
                      <SiteIcon url={result.url} size={18} />
                    </span>
                    <span className="search-result__text">
                      <span className="search-result__title">{result.title}</span>
                      <span className="search-result__url">{result.subtitle || result.url}</span>
                    </span>
                    <span className="search-result__kind">{t('search.webBadge')}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="search-page__empty">
                {webAvailable === false ? t('search.webUnavailable') : t('search.webNoResults')}
              </p>
            )}
          </section>
        ) : null}

        {query ? (
          <section className="search-page__providers" aria-label={t('search.externalTitle')}>
            <h2 className="search-page__providers-title">{t('search.externalTitle')}</h2>
            <div className="search-page__provider-grid">
              {PROVIDERS.map((provider) => (
                <button
                  key={provider.name}
                  type="button"
                  className="provider-chip"
                  onClick={() => openProvider(provider)}
                >
                  <span className="provider-chip__icon">
                    <SiteIcon url={provider.template.replace('%s', 'orbit')} size={18} />
                  </span>
                  <span className="provider-chip__text">
                    <span className="provider-chip__name">{provider.name}</span>
                    <span className="provider-chip__hint">{provider.hint}</span>
                  </span>
                  <Icon name="north_east" size={16} />
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

function kindLabel(kind: Suggestion['kind'], t: (key: never) => string): string {
  if (kind === 'bookmark') return t('rail.bookmarks' as never)
  if (kind === 'tab') return t('omnibox.kindTab' as never)
  if (kind === 'history') return t('rail.history' as never)
  return ''
}
