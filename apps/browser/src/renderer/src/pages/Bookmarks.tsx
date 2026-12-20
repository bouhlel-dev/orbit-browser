import { useEffect, useState } from 'react'
import { formatRelativeTime, prettyUrl, type BookmarkEntry } from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useLanguage, useT } from '../state'
import { SiteIcon } from '../components/SiteIcon'
import { navigateActiveTo, openInternal } from '../navigation'

export function BookmarksPage() {
  const t = useT()
  const language = useLanguage()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<BookmarkEntry[]>([])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      window.orbit.bookmarks
        .list(query)
        .then((result) => {
          if (!cancelled) setItems(result)
        })
        .catch(() => undefined)
    }, 100)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  return (
    <div className="page page--list">
      <header className="page__header">
        <div className="page__heading">
          <span className="page__icon">
            <Icon name="bookmarks" size={22} />
          </span>
          <div>
            <h1 className="page__title">{t('bookmarks.title')}</h1>
            <p className="page__subtitle">{t('bookmarks.subtitle')}</p>
          </div>
        </div>
      </header>

      <div className="search-field">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('bookmarks.search')}
          aria-label={t('bookmarks.search')}
          spellCheck={false}
        />
        {query ? (
          <button
            type="button"
            className="search-field__clear"
            aria-label={t('common.cancel')}
            onClick={() => setQuery('')}
          >
            <span className="msym">close</span>
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <OrbitMark size={52} />
          <p>{query ? t('bookmarks.emptyQuery', { query }) : t('bookmarks.empty')}</p>
          {query ? (
            <button type="button" className="m3-button m3-button--text" onClick={() => setQuery('')}>
              {t('common.cancel')}
            </button>
          ) : (
            <button
              type="button"
              className="m3-button m3-button--tonal"
              onClick={() => openInternal('home')}
            >
              <Icon name="public" size={18} />
              {t('bookmarks.browse')}
            </button>
          )}
        </div>
      ) : (
        <div className="groups">
          {items.map((entry) => (
            <div
              key={entry.id}
              className="list-row"
              role="link"
              tabIndex={0}
              onClick={() => navigateActiveTo(entry.url)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  navigateActiveTo(entry.url)
                }
              }}
            >
              <span className="list-row__icon">
                <SiteIcon url={entry.url} size={18} />
              </span>
              <span className="list-row__text">
                <span className="list-row__title">{entry.title || prettyUrl(entry.url)}</span>
                <span className="list-row__url">{prettyUrl(entry.url)}</span>
              </span>
              <span className="list-row__meta">
                {formatRelativeTime(entry.createdAt, language)}
              </span>
              <button
                type="button"
                className="list-row__action m3-icon-button"
                aria-label={t('bookmarks.remove')}
                title={t('bookmarks.remove')}
                onClick={(event) => {
                  event.stopPropagation()
                  void window.orbit.bookmarks.remove(entry.id).then(() => {
                    setItems((current) => current.filter((item) => item.id !== entry.id))
                  })
                }}
              >
                <span className="msym">delete</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
