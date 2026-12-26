import { useEffect, useMemo, useRef, useState } from 'react'
import type { AiActivity, AiEvent, AiStatus } from '@orbit/shared'
import { createVisi, expressTool, Visi, type AccentName, type VisiStore } from 'visi-react'
import { Icon, OrbitMark } from '@orbit/ui-theme'
import { useOrbit, useT } from '../state'

// One distinct gesture per click before the angry stage.
const CLICK_ACCENTS: readonly AccentName[] = [
  'up-nod',
  'soft-nod',
  'tilt',
  'small-beat',
  'body-lift',
  'hard-nod',
  'look-away',
  'glance',
  'lean-in',
  'reverse',
  'gap',
  'hold',
]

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

type ClickMood = 'calm' | 'delighted' | 'deflated' | 'angry'

// Normal for 2 clicks, then growing steps: having fun (4 clicks), sad (6), angry (13+).
function clickMood(count: number): ClickMood {
  if (count >= 13) return 'angry'
  if (count >= 7) return 'deflated'
  if (count >= 3) return 'delighted'
  return 'calm'
}

export function AssistantPresence() {
  const t = useT()
  const settings = useOrbit((state) => state.snapshot?.settings)
  const setAssistantOpen = useOrbit((state) => state.setAssistantOpen)
  const bumpAssistantChat = useOrbit((state) => state.bumpAssistantChat)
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
  const clickCountRef = useRef(0)
  const clickTimerRef = useRef<number | null>(null)
  const statusRef = useRef<AiStatus>('idle')
  const [reactionCount, setReactionCount] = useState(0)

  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(
    () => () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    },
    [],
  )

  const handleCharacterClick = () => {
    clickCountRef.current += 1
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    clickTimerRef.current = window.setTimeout(() => {
      clickCountRef.current = 0
      if (statusRef.current === 'idle') visi.idle()
    }, 6000)

    const n = clickCountRef.current
    const mood = clickMood(n)
    setReactionCount(n)
    if (mood === 'angry') visi.feel('angry', { hold: 1.6, over: 0.2 })
    else if (mood === 'deflated') visi.feel('deflated', { hold: 1.1, over: 0.25 })
    else if (mood === 'delighted') visi.feel('delighted', { hold: 0.9, over: 0.2 })
    else visi.feel('calm', { hold: 0.6, over: 0.2 })

    // Accents play while speaking; a distinct gesture fires on every click.
    visi.speak()
    const accent = n >= 13 ? 'shake' : CLICK_ACCENTS[(n - 1) % CLICK_ACCENTS.length]
    visi.accent(accent, {
      size: n >= 13 ? 1.5 : 1,
      speed: n >= 13 ? 1.4 : 1.6,
      side: n % 2 === 0 ? 'right' : 'left',
    })
  }

  const newChat = () => {
    void window.orbit.ai.reset().catch(() => undefined)
    bumpAssistantChat()
    setAssistantOpen(true)
  }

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
        className={`assistant-presence__character ${reactionCount ? (reactionCount % 2 ? 'is-reacting-odd' : 'is-reacting-even') : ''}`}
        data-mood={clickMood(reactionCount)}
        onClick={handleCharacterClick}
        aria-label={t('ai.poke')}
        title={t('ai.poke')}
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
      <div className="assistant-presence__actions">
        <button
          type="button"
          className="assistant-presence__action"
          aria-label={t('ai.newChat')}
          title={t('ai.newChat')}
          data-testid="assistant-new-chat"
          onClick={newChat}
        >
          <Icon name="add" size={16} />
        </button>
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
    </div>
  )
}
