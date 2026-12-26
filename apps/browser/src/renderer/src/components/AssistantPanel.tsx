import { useEffect, useRef, useState } from 'react'
import type { AiEvent, AiMessage, AiStatus } from '@orbit/shared'
import { Icon, IconButton, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'

export function AssistantPanel() {
  const t = useT()
  const settings = useOrbit((state) => state.snapshot?.settings)
  const focusNonce = useOrbit((state) => state.assistantFocusNonce)
  const chatNonce = useOrbit((state) => state.assistantChatNonce)
  const toggleAssistant = useOrbit((state) => state.toggleAssistant)
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [status, setStatus] = useState<AiStatus>('idle')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    window.orbit.ai
      .history()
      .then((items) => {
        if (alive) setMessages(items)
      })
      .catch(() => undefined)
    window.orbit.ai
      .status()
      .then((value) => {
        if (alive) setBusy(value.busy)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const off = window.orbit.onAiEvent((event: AiEvent) => {
      switch (event.type) {
        case 'status':
          setStatus(event.status)
          if (event.status === 'listening' || event.status === 'thinking') setBusy(true)
          break
        case 'message':
          setMessages((current) =>
            current.some((item) => item.id === event.message.id)
              ? current
              : [...current, event.message],
          )
          break
        case 'done':
          setBusy(false)
          break
      }
    })
    return off
  }, [])

  useEffect(() => {
    if (!focusNonce) return
    inputRef.current?.focus()
  }, [focusNonce])

  useEffect(() => {
    if (!chatNonce) return
    setMessages([])
    setStatus('idle')
    setBusy(false)
    setDraft('')
  }, [chatNonce])

  useEffect(() => {
    const node = logRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages, status])

  const send = () => {
    const prompt = draft.trim()
    if (!prompt || busy) return
    setDraft('')
    setBusy(true)
    setStatus('listening')
    void window.orbit.ai.ask(prompt).catch(() => setBusy(false))
  }

  const clear = () => {
    setMessages([])
    setStatus('idle')
    setBusy(false)
    void window.orbit.ai.reset()
  }

  const mode = settings?.aiMode ?? 'demo'
  const statusLabel = t(`ai.status.${status}` as Parameters<typeof t>[0])

  return (
    <aside className="assistant" aria-label={t('ai.title')} data-testid="assistant-panel">
      <header className="assistant__header">
        <div className="assistant__heading">
          <span className="assistant__avatar" aria-hidden="true">
            <OrbitMark size={30} />
          </span>
          <div className="assistant__titles">
            <h2 className="assistant__title">{t('ai.title')}</h2>
            <span className="assistant__meta">
              <span className="assistant__badge">
                {mode === 'demo' ? t('ai.demo') : t('ai.byok')}
              </span>
              <span className="assistant__status" role="status">
                {statusLabel}
              </span>
            </span>
          </div>
        </div>
        <div className="assistant__header-actions">
          <IconButton
            icon="settings"
            label={t('ai.settingsLink')}
            onClick={() =>
              void window.orbit.tabs.create({ url: 'orbit://settings', activate: true })
            }
          />
          <IconButton icon="close" label={t('ai.close')} onClick={toggleAssistant} />
        </div>
      </header>

      <div className="assistant__log" ref={logRef} role="log" aria-live="polite">
        {messages.length === 0 ? (
          <p className="assistant__empty">{t('ai.empty')}</p>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={`assistant__message assistant__message--${message.role}`}
            >
              {message.action ? (
                <span className="assistant__chip">
                  <Icon name="bolt" size={13} />
                  {message.action}
                </span>
              ) : null}
              <span className="assistant__bubble">{message.content}</span>
            </div>
          ))
        )}
      </div>

      <div className="assistant__composer">
        <textarea
          ref={inputRef}
          className="assistant__input"
          rows={2}
          value={draft}
          placeholder={t('ai.placeholder')}
          aria-label={t('ai.placeholder')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
        />
        <div className="assistant__composer-actions">
          <IconButton icon="delete_sweep" label={t('ai.clear')} onClick={clear} />
          {busy ? (
            <button
              type="button"
              className="m3-button m3-button--tonal assistant__send"
              onClick={() => void window.orbit.ai.cancel()}
            >
              <Icon name="stop" size={16} />
              {t('ai.stop')}
            </button>
          ) : (
            <button
              type="button"
              className="m3-button m3-button--filled assistant__send"
              disabled={!draft.trim()}
              onClick={send}
            >
              <Icon name="send" size={16} />
              {t('ai.send')}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
