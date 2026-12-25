import { useEffect, useMemo, useState } from 'react'
import type { AiActivity, AiEvent, AiStatus } from '@orbit/shared'
import { createVisi, expressTool, Visi, type VisiStore } from 'visi-react'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'

function applyActivity(visi: VisiStore<string>, activity: AiActivity): void {
  switch (activity) {
    case 'listening':
      visi.listen()
      break
    case 'thinking':
      visi.think()
      break
    case 'working':
      visi.work()
      break
    case 'speaking':
      visi.speak()
      break
    default:
      visi.idle()
  }
}

function applyStatus(visi: VisiStore<string>, status: AiStatus): void {
  if (status === 'listening') visi.listen()
  else if (status === 'thinking') visi.think()
  else if (status === 'acting') visi.work()
  else if (status === 'replying') visi.speak()
  else visi.idle()
}

export function AssistantPresence() {
  const t = useT()
  const settings = useOrbit((state) => state.snapshot?.settings)
  const toggleAssistant = useOrbit((state) => state.toggleAssistant)
  const assistantOpen = useOrbit((state) => state.assistantOpen)
  const voiceState = useOrbit((state) => state.voiceState)
  const voiceMessage = useOrbit((state) => state.voiceMessage)
  const [visi] = useState(() => createVisi<string>({ figure: 'lantern', restingMood: 'calm' }))
  const express = useMemo(() => expressTool(visi), [visi])
  const [status, setStatus] = useState<AiStatus>('idle')
  const [hasWebgl] = useState(() => {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl'))
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (settings?.aiCharacter) visi.character({ figure: settings.aiCharacter })
  }, [visi, settings?.aiCharacter])

  useEffect(() => {
    const off = window.orbit.onAiEvent((event: AiEvent) => {
      switch (event.type) {
        case 'expression':
          express.run(event.args)
          break
        case 'activity':
          applyActivity(visi, event.activity)
          break
        case 'status':
          setStatus(event.status)
          applyStatus(visi, event.status)
          break
        case 'done':
          setStatus((current) => {
            if (current === 'error') return current
            visi.idle()
            return 'idle'
          })
          break
      }
    })
    return off
  }, [express, visi])

  const voiceOn = Boolean(settings?.aiVoiceListening)
  const statusLabel = t(`ai.status.${status}` as Parameters<typeof t>[0])
  const voiceLabel = !voiceOn
    ? t('ai.voiceOff')
    : voiceState === 'error'
      ? (voiceMessage ?? t('ai.voiceUnavailable'))
      : voiceState === 'transcribing'
        ? t('ai.voiceTranscribing')
        : t('ai.listeningForVoice')
  const shownLabel = status !== 'idle' && voiceState !== 'error' ? statusLabel : voiceLabel

  return (
    <div className="assistant-presence" data-testid="assistant-presence">
      <button
        type="button"
        className={`assistant-presence__character ${assistantOpen ? 'is-open' : ''}`}
        onClick={toggleAssistant}
        aria-label={assistantOpen ? t('ai.close') : t('ai.open')}
        aria-pressed={assistantOpen}
        title={assistantOpen ? t('ai.close') : t('ai.open')}
      >
        <span className="assistant-presence__glow" aria-hidden="true" />
        <span className="assistant-presence__avatar" aria-hidden={hasWebgl ? undefined : true}>
          {hasWebgl ? (
            <Visi visi={visi} framing="face" label={t('ai.title')} />
          ) : (
            <OrbitMark size={56} />
          )}
        </span>
      </button>
      <div className="assistant-presence__meta">
        <span className="assistant-presence__name">{t('ai.title')}</span>
        <span
          className={`assistant-presence__status ${voiceState === 'error' ? 'is-error' : ''}`}
          role="status"
          data-testid="voice-status"
          data-voice-state={voiceState}
        >
          {shownLabel}
        </span>
      </div>
      <button
        type="button"
        className={`assistant-presence__mic ${voiceOn ? 'is-on' : ''}`}
        aria-label={voiceOn ? t('ai.voiceOn') : t('ai.voiceOff')}
        title={voiceOn ? t('ai.voiceOn') : t('ai.voiceOff')}
        onClick={() => void window.orbit.settings.update({ aiVoiceListening: !voiceOn })}
      >
        <Icon name={voiceOn ? 'mic' : 'mic_off'} size={16} />
      </button>
    </div>
  )
}
