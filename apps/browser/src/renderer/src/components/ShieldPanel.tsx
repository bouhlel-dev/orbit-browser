import { useEffect, useState } from 'react'
import { originOf, prettyUrl, type PermissionRequest, type SearchStatus, type ShieldStatus, type TabInfo } from '@orbit/shared'
import { Icon } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'
import { Popover } from './ui'

export function ShieldButton({ tab }: { tab: TabInfo | null }) {
  const t = useT()
  const holdOverlay = useOrbit((state) => state.holdOverlay)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<ShieldStatus | null>(null)
  const [searchStatus, setSearchStatus] = useState<SearchStatus | null>(null)
  const origin = originOf(tab?.url ?? '')
  const isWeb = tab?.kind === 'web' && Boolean(origin)

  useEffect(() => {
    if (!open) return
    return holdOverlay()
  }, [open, holdOverlay])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const load = () =>
      window.orbit.shield
        .status(origin || undefined)
        .then((next) => {
          if (!cancelled) setStatus(next)
        })
        .catch(() => undefined)
    load()
    const timer = window.setInterval(load, 1200)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [open, origin])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    window.orbit.search
      .status()
      .then((next) => {
        if (!cancelled) setSearchStatus(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open])

  const toggleSite = async () => {
    if (!origin) return
    const next = await window.orbit.shield.setSiteEnabled(origin, !(status?.siteEnabled ?? true))
    setStatus(next)
  }

  const toggleList = async (listId: string, enabled: boolean) => {
    await window.orbit.shield.setListEnabled(listId, enabled)
    const next = await window.orbit.shield.status(origin || undefined)
    setStatus(next)
  }

  const reset = async () => {
    if (!origin) return
    setStatus(await window.orbit.shield.resetSite(origin))
  }

  const blocked = status?.blocked ?? 0

  return (
    <div className="shield-wrap">
      <button
        type="button"
        className={`toolbar__icon-button shield-button ${open ? 'is-active' : ''}`}
        aria-label={t('shield.title')}
        aria-expanded={open}
        title={t('shield.title')}
        data-popover-trigger
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={status?.enabled === false ? 'gpp_maybe' : 'shield'} size={20} />
        {blocked > 0 ? <span className="shield-button__badge">{blocked > 99 ? '99+' : blocked}</span> : null}
      </button>

      <Popover open={open} onClose={() => setOpen(false)} label={t('shield.title')}>
        <div className="shield-popover">
          <div className="shield-popover__head">
            <span className="shield-popover__icon">
              <Icon name="shield" size={18} />
            </span>
            <div>
              <p className="shield-popover__title">{t('shield.title')}</p>
              <p className="shield-popover__site">
                {isWeb && tab ? prettyUrl(tab.url) : t('shield.noSite')}
              </p>
            </div>
          </div>

          <div className="shield-popover__rows">
            <div className="shield-row">
              <span>{t('shield.trackers')}</span>
              <strong>{blocked}</strong>
            </div>
            <div className="shield-row">
              <span>{t('shield.allowed')}</span>
              <strong>{status?.allowed ?? 0}</strong>
            </div>
            <div className="shield-row">
              <span>{t('shield.thirdParty')}</span>
              <span className="shield-row__muted">{t('shield.sessionOnly')}</span>
            </div>
          </div>

          {isWeb ? (
            <label className="shield-toggle">
              <span>{t('shield.siteEnabled')}</span>
              <input
                type="checkbox"
                checked={status?.siteEnabled ?? true}
                onChange={() => void toggleSite()}
              />
            </label>
          ) : null}

          <div className="shield-popover__section">
            <p className="shield-popover__section-title">{t('shield.filterLists')}</p>
            <div className="shield-popover__lists">
              {(status?.lists ?? []).map((list) => (
                <label key={list.id} className="shield-list">
                  <span className="shield-list__text">
                    <span className="shield-list__name">{list.name}</span>
                    <span className="shield-list__desc">{list.description}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={list.enabled}
                    onChange={(event) => void toggleList(list.id, event.target.checked)}
                  />
                </label>
              ))}
            </div>
          </div>

          {status?.permissions?.length ? (
            <div className="shield-popover__section">
              <p className="shield-popover__section-title">{t('shield.permissions')}</p>
              <div className="shield-popover__perms">
                {status.permissions.map((rule) => (
                  <div key={`${rule.origin}:${rule.permission}`} className="shield-row">
                    <span>{rule.permission}</span>
                    <span className="shield-row__muted">{rule.decision}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {isWeb ? (
            <button type="button" className="shield-reset" onClick={() => void reset()}>
              {t('shield.reset')}
            </button>
          ) : null}

          {searchStatus ? (
            <div className="shield-popover__section">
              <p className="shield-popover__section-title">Index</p>
              <div className="shield-popover__perms">
                <div className="shield-row">
                  <span>Local</span>
                  <span className="shield-row__muted">{searchStatus.local.documents} docs</span>
                </div>
                <div className="shield-row">
                  <span>Web</span>
                  <span className="shield-row__muted">
                    {searchStatus.web.available
                      ? `${searchStatus.web.docs ?? 0} docs / ${searchStatus.web.queued ?? 0} queued`
                      : 'offline'}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <p className="shield-popover__note">{t('shield.note')}</p>
        </div>
      </Popover>
    </div>
  )
}

export function PermissionPrompt() {
  const t = useT()
  const holdOverlay = useOrbit((state) => state.holdOverlay)
  const [request, setRequest] = useState<PermissionRequest | null>(null)
  const [remember, setRemember] = useState(true)

  useEffect(() => window.orbit.onPermissionRequest((next) => setRequest(next)), [])

  useEffect(() => {
    if (!request) return
    return holdOverlay()
  }, [request, holdOverlay])

  if (!request) return null

  const decide = async (decision: 'allow' | 'deny') => {
    await window.orbit.shield.resolvePermission(request.id, decision, remember)
    setRequest(null)
    setRemember(true)
  }

  return (
    <div className="permission-prompt" role="dialog" aria-label={t('shield.permissionTitle')}>
      <div className="permission-prompt__icon">
        <Icon name="security" size={20} />
      </div>
      <div className="permission-prompt__body">
        <p className="permission-prompt__title">{t('shield.permissionTitle')}</p>
        <p className="permission-prompt__text">
          {t('shield.permissionBody', { origin: request.origin, permission: request.permission })}
        </p>
        <label className="permission-prompt__remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>{t('shield.permissionRemember')}</span>
        </label>
      </div>
      <div className="permission-prompt__actions">
        <button type="button" className="m3-button m3-button--text" onClick={() => void decide('deny')}>
          {t('shield.deny')}
        </button>
        <button type="button" className="m3-button m3-button--filled" onClick={() => void decide('allow')}>
          {t('shield.allow')}
        </button>
      </div>
    </div>
  )
}
