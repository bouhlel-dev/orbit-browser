import { useEffect, useState } from 'react'
import { formatRelativeTime, prettyUrl, type HistoryEntry } from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useLanguage, useT } from '../state'
import { SiteIcon } from '../components/SiteIcon'
import { ConfirmDialog } from '../components/ui'
import { groupHistory } from '../lib/format'
import { navigateActiveTo, openInternal } from '../navigation'

export function HistoryPage() {
  const t = useT()
  const language = useLanguage()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<HistoryEntry[]>([])
  const [total, setTotal] = useState(0)
  const [limit, setLimit] = useState(100)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      window.orbit.history
        .search(query, limit, 0)
        .then((result) => {
          if (cancelled) return
          setItems(result.items)
          setTotal(result.total)
        })
        .catch(() => undefined)
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, limit])

  const remove = (id: number) => {
    void window.orbit.history.remove(id).then(() => {
      setItems((current) => current.filter((entry) => entry.id !== id))
      setTotal((value) => Math.max(0, value - 1))
    })
  }

  const groups = groupHistory(items, t)

  return (
    <div className="page page--list">
      <header className="page__header">
        <div className="page__heading">
          <span className="page__icon">
            <Icon name="history" size={22} />
          </span>
          <div>
            <h1 className="page__title">{t('history.title')}</h1>
            <p className="page__subtitle">{t('history.subtitle')}</p>
          </div>
        </div>
        <div className="page__actions">
          <button
            type="button"
            className="m3-button m3-button--text"
            disabled={total === 0}
            onClick={() => setConfirmClear(true)}
          >
            {t('history.clear')}
          </button>
        </div>
      </header>

      <div className="search-field">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setLimit(100)
          }}
          placeholder={t('history.search')}
          aria-label={t('history.search')}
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

      {groups.length === 0 ? (
        <div className="empty-state">
          <OrbitMark size={52} />
          <p>{query ? t('history.emptyQuery', { query }) : t('history.empty')}</p>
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
              <Icon name="travel_explore" size={18} />
              {t('history.explore')}
            </button>
          )}
        </div>
      ) : (
        <div className="groups">
          {groups.map((group) => (
            <section key={group.key} className="group" aria-label={group.label}>
              <h2 className="group__label">{group.label}</h2>
              {group.entries.map((entry) => (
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
                    {formatRelativeTime(entry.visitedAt, language)}
                  </span>
                  <button
                    type="button"
                    className="list-row__action m3-icon-button"
                    aria-label={t('history.delete')}
                    title={t('history.delete')}
                    onClick={(event) => {
                      event.stopPropagation()
                      remove(entry.id)
                    }}
                  >
                    <span className="msym">delete</span>
                  </button>
                </div>
              ))}
            </section>
          ))}
          {items.length < total ? (
            <button
              type="button"
              className="m3-button m3-button--tonal load-more"
              onClick={() => setLimit((value) => value + 100)}
            >
              {t('common.loadMore')} ({total - items.length})
            </button>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title={t('history.clear')}
        body={t('history.clearConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false)
          void window.orbit.history.clear().then(() => {
            setItems([])
            setTotal(0)
          })
        }}
      />
    </div>
  )
}
