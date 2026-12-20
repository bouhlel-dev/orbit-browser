import { useState, type CSSProperties } from 'react'
import {
  accentRoles,
  Icon,
  IconButton,
  workspaceAccents,
  type WorkspaceAccent,
} from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { useOrbitAccent, useThemeMode } from '../theme'
import { openInternal } from '../navigation'
import { MenuPanel, Popover } from './ui'

export function OrbitRail() {
  const snapshot = useOrbit((state) => state.snapshot)
  const t = useT()
  const mode = useThemeMode()
  const [creating, setCreating] = useState(false)
  if (!snapshot) return <nav className="rail" aria-label={t('rail.orbits')} />

  return (
    <nav className="rail" aria-label={t('rail.orbits')}>
      <div className="rail__orbits">
        {snapshot.orbits.map((orbit, index) => (
          <RailOrbit
            key={orbit.id}
            name={orbit.name}
            seed={orbit.seed}
            active={orbit.id === snapshot.activeOrbitId}
            mode={mode}
            shortcut={index < 6 ? index + 1 : undefined}
            onSelect={() => {
              if (orbit.id !== snapshot.activeOrbitId) {
                void window.orbit.orbits.activate(orbit.id)
              }
            }}
          />
        ))}
        <button
          type="button"
          className="rail__new-orbit"
          title={t('rail.newOrbit')}
          aria-label={t('rail.newOrbit')}
          onClick={() => setCreating(true)}
        >
          <Icon name="add" size={20} />
        </button>
      </div>

      <div className="rail__divider" role="separator" />

      <div className="rail__tools">
        <IconButton
          icon="bookmarks"
          label={t('rail.bookmarks')}
          onClick={() => openInternal('bookmarks')}
        />
        <IconButton
          icon="history"
          label={t('rail.history')}
          onClick={() => openInternal('history')}
        />
        <IconButton icon="download" label={t('rail.downloads')} disabled />
        <IconButton icon="sticky_note_2" label={t('rail.notes')} disabled />
      </div>

      <div className="rail__bottom">
        <ProfileButton />
        <IconButton
          icon="settings"
          label={t('rail.settings')}
          onClick={() => openInternal('settings')}
        />
      </div>

      {creating ? <CreateOrbitDialog onClose={() => setCreating(false)} /> : null}
    </nav>
  )
}

function RailOrbit({
  name,
  seed,
  active,
  mode,
  shortcut,
  onSelect,
}: {
  name: string
  seed: string
  active: boolean
  mode: 'light' | 'dark' | 'eclipse'
  shortcut?: number
  onSelect: () => void
}) {
  const accent = useOrbitAccent(seed, mode)
  const initial = name.trim().charAt(0).toUpperCase() || '◦'
  const title = shortcut ? `${name}  (Ctrl+${shortcut})` : name

  return (
    <button
      type="button"
      className={`rail-orbit ${active ? 'is-active' : ''}`}
      style={
        {
          '--orbit-ring': accent.accent,
          '--orbit-on-container': accent.onContainer,
          '--orbit-container': accent.container,
        } as CSSProperties
      }
      aria-current={active ? 'page' : undefined}
      title={title}
      onClick={onSelect}
    >
      <span className="rail-orbit__ring">
        <span className="rail-orbit__disc" aria-hidden="true">
          {initial}
        </span>
        <span className="rail-orbit__dot" aria-hidden="true" />
      </span>
      <span className="rail-orbit__label">{name}</span>
    </button>
  )
}

function ProfileButton() {
  const t = useT()
  const snapshot = useOrbit((state) => state.snapshot)
  const [open, setOpen] = useState(false)
  if (!snapshot) return null

  const cycleTheme = () => {
    const order = ['system', 'light', 'dark', 'eclipse'] as const
    const index = order.indexOf(snapshot.settings.theme)
    const next = order[(index + 1) % order.length]!
    void window.orbit.settings.update({ theme: next })
  }

  return (
    <div className="menu-anchor">
      <button
        type="button"
        className="profile-button"
        data-popover-trigger
        aria-label={t('profile.title')}
        aria-expanded={open}
        title={t('profile.title')}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="profile-button__avatar">A</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="start" label={t('profile.title')}>
        <div className="profile-popover">
          <div className="profile-popover__header">
            <span className="profile-button__avatar profile-button__avatar--large">A</span>
            <div>
              <div className="profile-popover__name">{t('profile.default')}</div>
              <div className="profile-popover__meta">{t('profile.device')}</div>
            </div>
          </div>
          <MenuPanel
            items={[
              {
                icon: 'palette',
                label: `${t('settings.theme')} · ${snapshot.settings.theme}`,
                onSelect: cycleTheme,
              },
              {
                icon: 'settings',
                label: t('rail.settings'),
                onSelect: () => {
                  setOpen(false)
                  openInternal('settings')
                },
              },
              {
                icon: 'dark_mode',
                label: t('profile.eclipseSoon'),
                disabled: true,
                onSelect: () => undefined,
              },
            ]}
          />
        </div>
      </Popover>
    </div>
  )
}

function CreateOrbitDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const snapshot = useOrbit((state) => state.snapshot)
  const mode = useThemeMode()
  const [name, setName] = useState('')
  const [accentId, setAccentId] = useState('nova')
  const [busy, setBusy] = useState(false)

  const create = async () => {
    if (busy) return
    setBusy(true)
    try {
      const nextNumber = (snapshot?.orbits.length ?? 0) + 1
      await window.orbit.orbits.create(name.trim() || `Orbit ${nextNumber}`, accentId)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-orbit-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 className="dialog__title" id="create-orbit-title">
          {t('rail.newOrbit')}
        </h2>
        <label className="field">
          <span className="field__label">{t('rail.orbitName')}</span>
          <input
            autoFocus
            className="field__input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void create()
            }}
            placeholder={`Orbit ${(snapshot?.orbits.length ?? 0) + 1}`}
            maxLength={40}
          />
        </label>
        <div className="field">
          <span className="field__label">{t('rail.orbitAccent')}</span>
          <div className="accent-swatches">
            {workspaceAccents.map((accent) => (
              <AccentSwatch
                key={accent.id}
                accent={accent}
                mode={mode}
                selected={accent.id === accentId}
                onSelect={() => setAccentId(accent.id)}
              />
            ))}
          </div>
        </div>
        <div className="dialog__actions">
          <button type="button" className="m3-button m3-button--text" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="m3-button m3-button--filled"
            disabled={busy}
            onClick={() => void create()}
          >
            {t('rail.create')}
          </button>
        </div>
      </div>
    </div>
  )
}

function AccentSwatch({
  accent,
  mode,
  selected,
  onSelect,
}: {
  accent: WorkspaceAccent
  mode: 'light' | 'dark' | 'eclipse'
  selected: boolean
  onSelect: () => void
}) {
  const roles = accentRoles(accent.seed, mode)
  return (
    <button
      type="button"
      className={`accent-swatch ${selected ? 'is-selected' : ''}`}
      style={{ background: roles.accent, color: roles.onAccent }}
      aria-label={accent.name}
      aria-pressed={selected}
      title={accent.name}
      onClick={onSelect}
    >
      {selected ? <span className="msym">check</span> : null}
    </button>
  )
}
