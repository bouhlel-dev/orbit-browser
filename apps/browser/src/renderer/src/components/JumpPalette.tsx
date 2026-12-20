import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { foldText, prettyUrl, type TabInfo } from '@orbit/shared'
import { accentRoles, Icon } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { useThemeMode } from '../theme'
import { displayTitle } from '../lib/format'
import { SiteIcon } from './SiteIcon'

export function JumpPalette() {
  const t = useT()
  const open = useOrbit((state) => state.jumpOpen)
  const close = useOrbit((state) => state.closeJump)
  const snapshot = useOrbit((state) => state.snapshot)
  const mode = useThemeMode()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelected(0)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => window.clearTimeout(timer)
  }, [open])

  const orbitNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const orbit of snapshot?.orbits ?? []) map.set(orbit.id, orbit.name)
    return map
  }, [snapshot?.orbits])

  const results = useMemo(() => {
    const tabs = snapshot?.tabs ?? []
    const folded = foldText(query)
    if (!folded) return tabs.slice(0, 30)
    return tabs
      .filter((tab) => {
        const orbit = orbitNames.get(tab.orbitId) ?? ''
        return foldText(`${tab.title} ${tab.url} ${orbit}`).includes(folded)
      })
      .slice(0, 30)
  }, [snapshot?.tabs, query, orbitNames])

  useEffect(() => setSelected(0), [query])

  if (!open || !snapshot) return null

  const jumpTo = (tab: TabInfo) => {
    void window.orbit.tabs.activate(tab.id)
    close()
  }

  const newTab = () => {
    void window.orbit.tabs.create({ activate: true })
    close()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (results.length) setSelected((index) => (index + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (results.length) setSelected((index) => (index - 1 + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const target = results[selected]
      if (target) jumpTo(target)
      else if (query.trim()) {
        void window.orbit.omnibox.open(query)
        close()
      }
    }
  }

  return (
    <div className="jump-scrim" onMouseDown={close}>
      <div
        className="jump"
        role="dialog"
        aria-modal="true"
        aria-label={t('jump.title')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="jump__search">
          <Icon name="travel_explore" size={20} />
          <input
            ref={inputRef}
            className="jump__input"
            value={query}
            spellCheck={false}
            placeholder={t('jump.placeholder')}
            aria-label={t('jump.placeholder')}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="jump-listbox"
            aria-activedescendant={
              results[selected] ? `jump-option-${results[selected].id}` : undefined
            }
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd className="jump__kbd">esc</kbd>
        </div>

        <div className="jump__list" id="jump-listbox" role="listbox" aria-label={t('tabs.label')}>
          {results.length === 0 ? (
            <p className="jump__empty">{t('jump.empty')}</p>
          ) : (
            results.map((tab, index) => {
              const orbit = snapshot.orbits.find((entry) => entry.id === tab.orbitId)
              const dot = orbit ? accentRoles(orbit.seed, mode).accent : undefined
              return (
                <button
                  key={tab.id}
                  type="button"
                  id={`jump-option-${tab.id}`}
                  role="option"
                  aria-selected={index === selected}
                  className={`jump__item ${index === selected ? 'is-selected' : ''}`}
                  onMouseEnter={() => setSelected(index)}
                  onClick={() => jumpTo(tab)}
                >
                  <span className="jump__dot" style={{ background: dot }} aria-hidden="true" />
                  <span className="jump__icon">
                    <SiteIcon url={tab.url} faviconUrl={tab.faviconUrl} size={16} />
                  </span>
                  <span className="jump__text">
                    <span className="jump__title">{displayTitle(tab, t)}</span>
                    <span className="jump__url">{prettyUrl(tab.url) || 'orbit://home'}</span>
                  </span>
                  <span className="jump__orbit">{orbit?.name ?? ''}</span>
                  {index === selected ? <Icon name="keyboard_return" size={16} /> : null}
                </button>
              )
            })
          )}
        </div>

        <footer className="jump__footer">
          <span className="jump__hint">{t('jump.hint')}</span>
          <button type="button" className="jump__new" onClick={newTab}>
            <Icon name="add" size={16} />
            {t('jump.newTab')}
          </button>
        </footer>
      </div>
    </div>
  )
}
