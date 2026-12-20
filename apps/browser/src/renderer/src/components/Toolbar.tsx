import { useEffect, useMemo, useRef, useState } from 'react'
import { isWebUrl, parseInternalUrl, prettyUrl, type Suggestion, type TabInfo } from '@orbit/shared'
import { useOrbit, useT } from '../state'
import { displayTitle } from '../lib/format'
import { SiteIcon } from './SiteIcon'
import { Icon, IconButton } from '@orbit/ui-theme'
import { ShieldButton } from './ShieldPanel'

function displayValue(tab: TabInfo | null): string {
  if (!tab) return ''
  if (tab.kind === 'internal') {
    const parsed = parseInternalUrl(tab.url)
    if (!parsed || parsed.page === 'home') return ''
    const query = parsed.query.toString()
    return query ? `orbit://${parsed.page}?${query}` : `orbit://${parsed.page}`
  }
  return prettyUrl(tab.url)
}

export function Omnibox() {
  const t = useT()
  const snapshot = useOrbit((state) => state.snapshot)
  const focusNonce = useOrbit((state) => state.focusNonce)
  const notify = useOrbit((state) => state.notify)
  const holdOverlay = useOrbit((state) => state.holdOverlay)
  const activeTab = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null

  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [value, setValue] = useState(() => displayValue(activeTab))
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [selected, setSelected] = useState(-1)
  const [bookmarked, setBookmarked] = useState(false)
  const requestId = useRef(0)

  const display = displayValue(activeTab)
  const controlUrl = activeTab?.url ?? ''
  const isWeb = Boolean(activeTab && activeTab.kind === 'web' && isWebUrl(controlUrl))

  useEffect(() => {
    if (!focused) setValue(display)
  }, [display, focused])

  useEffect(() => {
    if (!focusNonce) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [focusNonce])

  useEffect(() => {
    if (!focused) return
    const id = ++requestId.current
    const timer = window.setTimeout(() => {
      window.orbit.omnibox
        .suggest(value.trim())
        .then((next) => {
          if (id !== requestId.current) return
          setSuggestions(next)
          setSelected(-1)
        })
        .catch(() => {
          /* ignore transient IPC errors */
        })
    }, 30)
    return () => window.clearTimeout(timer)
  }, [value, focused])

  useEffect(() => {
    if (!isWeb) {
      setBookmarked(false)
      return
    }
    let cancelled = false
    window.orbit.bookmarks
      .find(controlUrl)
      .then((found) => {
        if (!cancelled) setBookmarked(found)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [controlUrl, isWeb])

  const securityIcon = useMemo(() => {
    if (!activeTab || activeTab.kind === 'internal') return 'search'
    if (activeTab.url.startsWith('https://')) return 'lock'
    if (activeTab.url.startsWith('http://')) return 'language'
    return 'public'
  }, [activeTab])

  const submit = (newTab = false) => {
    const choice = selected >= 0 ? suggestions[selected] : null
    const input = choice ? choice.url : value
    if (!input.trim()) return
    void window.orbit.omnibox.open(input, newTab)
    setSuggestions([])
    setFocused(false)
    inputRef.current?.blur()
  }

  const toggleBookmark = async () => {
    if (!activeTab || !isWeb) return
    const result = await window.orbit.bookmarks.toggle(activeTab.url, displayTitle(activeTab, t))
    setBookmarked(result.bookmarked)
    notify(result.bookmarked ? t('omnibox.bookmarked') : t('omnibox.removedBookmark'))
  }

  const listOpen = focused && suggestions.length > 0

  useEffect(() => {
    if (!listOpen) return
    return holdOverlay()
  }, [listOpen, holdOverlay])

  return (
    <div className={`omnibox ${focused ? 'is-focused' : ''}`}>
      <span className="omnibox__leading" aria-hidden="true">
        <Icon name={securityIcon} size={18} />
      </span>
      <input
        ref={inputRef}
        className="omnibox__input"
        value={value}
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={t('omnibox.placeholder')}
        aria-label={t('omnibox.placeholder')}
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls="omnibox-listbox"
        aria-activedescendant={selected >= 0 ? `omnibox-option-${selected}` : undefined}
        role="combobox"
        onChange={(event) => setValue(event.target.value)}
        onFocus={() => {
          setFocused(true)
          setSelected(-1)
          const input = inputRef.current
          if (input) input.select()
        }}
        onBlur={() => {
          window.setTimeout(() => {
            setFocused(false)
            setSuggestions([])
          }, 120)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            if (suggestions.length) {
              setSelected((index) => (index + 1) % suggestions.length)
            }
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            if (suggestions.length) {
              setSelected((index) => (index - 1 + suggestions.length) % suggestions.length)
            }
          } else if (event.key === 'Enter') {
            event.preventDefault()
            submit(event.ctrlKey || event.metaKey)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setSuggestions([])
            inputRef.current?.blur()
          }
        }}
      />
      {isWeb ? (
        <button
          type="button"
          className={`omnibox__star ${bookmarked ? 'is-bookmarked' : ''}`}
          aria-label={bookmarked ? t('omnibox.removeBookmark') : t('omnibox.bookmark')}
          title={bookmarked ? t('omnibox.removeBookmark') : t('omnibox.bookmark')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void toggleBookmark()}
        >
          <span className="msym">{bookmarked ? 'star' : 'star_border'}</span>
        </button>
      ) : null}

      {listOpen ? (
        <div className="omnibox__results" id="omnibox-listbox" role="listbox">
          {suggestions.map((suggestion, index) => (
            <div
              key={suggestion.id}
              id={`omnibox-option-${index}`}
              role="option"
              aria-selected={index === selected}
              className={`omnibox__result ${index === selected ? 'is-selected' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setSelected(index)}
              onClick={() => {
                void window.orbit.omnibox.open(suggestion.url, false)
                setFocused(false)
                setSuggestions([])
                inputRef.current?.blur()
              }}
            >
              <span className="omnibox__result-icon">
                {suggestion.kind === 'search' ? (
                  <span className="omnibox__search-chip">
                    <Icon name="search" size={16} />
                  </span>
                ) : (
                  <SiteIcon url={suggestion.url} size={16} />
                )}
              </span>
              <span className="omnibox__result-text">
                <span className="omnibox__result-title">{suggestion.title}</span>
                <span className="omnibox__result-url">
                  {suggestion.kind === 'search'
                    ? t('settings.searchEngine.orbit')
                    : prettyUrl(suggestion.url)}
                </span>
              </span>
              <span className="omnibox__result-kind">
                {suggestion.kind === 'history'
                  ? t('rail.history')
                  : suggestion.kind === 'bookmark'
                    ? t('rail.bookmarks')
                    : suggestion.kind === 'tab'
                      ? t('omnibox.kindTab')
                      : ''}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function Toolbar() {
  const snapshot = useOrbit((state) => state.snapshot)
  const t = useT()
  const activeTab = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
  const isWeb = activeTab?.kind === 'web'

  return (
    <div className="toolbar">
      <div className="toolbar__nav">
        <IconButton
          icon="arrow_back"
          label={t('nav.back')}
          disabled={!activeTab || !isWeb || !activeTab.canGoBack}
          onClick={() => activeTab && window.orbit.tabs.back(activeTab.id)}
        />
        <IconButton
          icon="arrow_forward"
          label={t('nav.forward')}
          disabled={!activeTab || !isWeb || !activeTab.canGoForward}
          onClick={() => activeTab && window.orbit.tabs.forward(activeTab.id)}
        />
        <IconButton
          icon={activeTab?.loading ? 'close' : 'refresh'}
          label={activeTab?.loading ? t('nav.stop') : t('nav.reload')}
          disabled={!activeTab || !isWeb}
          onClick={() => {
            if (!activeTab) return
            if (activeTab.loading) void window.orbit.tabs.stop(activeTab.id)
            else void window.orbit.tabs.reload(activeTab.id)
          }}
        />
      </div>

      <Omnibox />

      <div className="toolbar__actions">
        <ShieldButton tab={activeTab} />
      </div>
    </div>
  )
}
