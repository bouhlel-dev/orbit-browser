import { useEffect, useState } from 'react'
import { formatRelativeTime, hostOf, prettyUrl, type HistoryEntry } from '@orbit/shared'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useLanguage, useOrbit, useT } from '../state'
import { SiteIcon } from '../components/SiteIcon'
import { navigateActiveTo, openInternal } from '../navigation'
import { AssistantPresence } from '../components/AssistantPresence'

interface Tile {
  title: string
  url: string
}

const FALLBACK_TILES: Tile[] = [
  { title: 'DuckDuckGo', url: 'https://duckduckgo.com' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org' },
  { title: 'GitHub', url: 'https://github.com' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com' },
  { title: 'YouTube', url: 'https://www.youtube.com' },
  { title: 'MDN', url: 'https://developer.mozilla.org' },
  { title: 'Reddit', url: 'https://www.reddit.com' },
  { title: 'Orbit Search', url: 'orbit://search' },
]

function tileHint(url: string): string {
  return hostOf(url) || prettyUrl(url)
}

export function HomePage() {
  const t = useT()
  const language = useLanguage()
  const notify = useOrbit((state) => state.notify)
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [tiles, setTiles] = useState<Tile[]>(FALLBACK_TILES)

  useEffect(() => {
    let cancelled = false
    Promise.all([window.orbit.history.top(8), window.orbit.history.search('', 4, 0)])
      .then(([top, history]) => {
        if (cancelled) return
        setRecent(history.items)
        if (top.length >= 4) {
          setTiles(
            top.slice(0, 8).map((entry) => ({
              title: entry.title || prettyUrl(entry.url),
              url: entry.url,
            })),
          )
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const open = (url: string) => {
    if (url) navigateActiveTo(url)
  }

  return (
    <div className="page home">
      <div className="home__center">
        <div className="home__assistant">
          <AssistantPresence />
        </div>
        <header className="home__header">
          <span className="home__eyebrow">
            <OrbitMark size={16} />
            {t('nav.home')}
          </span>
          <h1 className="home__greeting">{t('home.greeting')}</h1>
          <p className="home__subtitle">{t('home.subtitle')}</p>
        </header>

        <form
          className="home__search"
          onSubmit={(event) => {
            event.preventDefault()
            if (!query.trim()) {
              notify(t('home.searchPlaceholder'))
              return
            }
            void window.orbit.omnibox.open(query)
            setQuery('')
          }}
        >
          <Icon name="search" size={20} />
          <input
            className="home__search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('home.searchPlaceholder')}
            aria-label={t('home.searchPlaceholder')}
            autoFocus
          />
          <button type="submit" className="home__search-go" aria-label={t('search.title')}>
            <Icon name="arrow_forward" size={18} />
          </button>
        </form>

        <nav className="home__actions" aria-label={t('home.quickActions')}>
          <button type="button" className="chip" onClick={() => openInternal('history')}>
            <Icon name="history" size={16} />
            {t('rail.history')}
          </button>
          <button type="button" className="chip" onClick={() => openInternal('bookmarks')}>
            <Icon name="bookmarks" size={16} />
            {t('rail.bookmarks')}
          </button>
          <button type="button" className="chip" onClick={() => openInternal('settings')}>
            <Icon name="tune" size={16} />
            {t('rail.settings')}
          </button>
        </nav>

        <section className="home__section" aria-labelledby="home-shortcuts">
          <div className="home__section-head">
            <h2 className="home__section-title" id="home-shortcuts">
              {t('home.tiles')}
            </h2>
          </div>
          <div className="home__grid">
            {tiles.slice(0, 8).map((tile, index) => (
              <button
                key={tile.url}
                type="button"
                className="home-card"
                onClick={() => open(tile.url)}
                title={tile.title}
                style={{ animationDelay: `${index * 18}ms` }}
              >
                <span className="home-card__disc">
                  <SiteIcon url={tile.url} size={20} />
                </span>
                <span className="home-card__text">
                  <span className="home-card__title">{tile.title}</span>
                  <span className="home-card__host">{tileHint(tile.url)}</span>
                </span>
                <span className="msym home-card__go" aria-hidden="true">
                  arrow_outward
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="home__section" aria-labelledby="home-recent">
          <div className="home__section-head">
            <h2 className="home__section-title" id="home-recent">
              {t('home.recent')}
            </h2>
          </div>
          {recent.length > 0 ? (
            <div className="home__recent-chips">
              {recent.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="chip"
                  onClick={() => open(entry.url)}
                  title={entry.title || prettyUrl(entry.url)}
                >
                  <SiteIcon url={entry.url} size={14} />
                  <span className="chip__label">{entry.title || prettyUrl(entry.url)}</span>
                  <span className="chip__meta">
                    {formatRelativeTime(entry.visitedAt, language)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="home__empty">{t('home.noRecent')}</p>
          )}
        </section>

        <p className="home__hint">{t('home.orbitHint')}</p>
      </div>
    </div>
  )
}
