import { useEffect, useRef } from 'react'
import { useOrbit, useT } from '../state'

const TARGET_RATE = 16_000
const TICK_MS = 30
const SILENCE_END_MS = 480
const MIN_SPEECH_MS = 220
const MAX_SEGMENT_MS = 12_000

function encodeWav(samples: Float32Array, sourceRate: number): string {
  const length = Math.max(1, Math.round((samples.length * TARGET_RATE) / sourceRate))
  const dataBytes = length * 2
  const wav = new Uint8Array(44 + dataBytes)
  const view = new DataView(wav.buffer)
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) wav[offset + i] = text.charCodeAt(i)
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, TARGET_RATE, true)
  view.setUint32(28, TARGET_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, dataBytes, true)

  const ratio = sourceRate / TARGET_RATE
  for (let i = 0; i < length; i++) {
    const pos = i * ratio
    const left = Math.floor(pos)
    const right = Math.min(left + 1, samples.length - 1)
    const weight = pos - left
    const value = (samples[left] ?? 0) * (1 - weight) + (samples[right] ?? 0) * weight
    const clamped = Math.max(-1, Math.min(1, value))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
  }

  let binary = ''
  for (let i = 0; i < wav.length; i += 0x8000) {
    binary += String.fromCharCode(...wav.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function languageOf(preference: string | undefined): 'en' | 'fr' | 'ja' {
  return preference === 'fr' ? 'fr' : preference === 'ja' ? 'ja' : 'en'
}

/**
 * Continuous microphone listener. Segments speech with a simple adaptive VAD,
 * encodes 16 kHz PCM WAV in the renderer, and hands it to the main process for
 * transcription (where the API key and offline Windows recognizer live).
 */
export function AssistantVoiceListener() {
  const settings = useOrbit((state) => state.snapshot?.settings)
  const setVoiceState = useOrbit((state) => state.setVoiceState)
  const t = useT()
  const tRef = useRef(t)
  tRef.current = t
  const assistantBusyRef = useRef(false)
  const language = languageOf(settings?.language)

  useEffect(() => {
    return window.orbit.onAiEvent((event) => {
      if (event.type === 'status') {
        assistantBusyRef.current =
          event.status === 'listening' || event.status === 'thinking' || event.status === 'acting'
      } else if (event.type === 'done') {
        assistantBusyRef.current = false
      }
    })
  }, [])

  useEffect(() => {
    const enabled = Boolean(settings?.aiVoiceListening)
    if (!enabled) {
      setVoiceState('idle')
      return
    }

    let cancelled = false
    let stream: MediaStream | null = null
    let context: AudioContext | null = null
    let timer: number | null = null
    let errorTimer: number | null = null
    let inFlight = false
    let noiseFloor = 0.006
    let active = false
    let voicedMs = 0
    let silenceMs = 0
    let segmentStart = 0
    let samples: number[] = []

    const fail = (message: string) => {
      if (cancelled) return
      setVoiceState('error', message)
      if (errorTimer !== null) window.clearTimeout(errorTimer)
      errorTimer = window.setTimeout(() => {
        errorTimer = null
        if (!cancelled) setVoiceState('listening')
      }, 4500)
    }

    const submit = async (clip: Float32Array, sampleRate: number) => {
      if (cancelled || inFlight || assistantBusyRef.current) return
      inFlight = true
      setVoiceState('transcribing')
      try {
        const audioBase64 = encodeWav(clip, sampleRate)
        const result = await window.orbit.ai.transcribe(audioBase64, language)
        if (result.text && !cancelled) {
          await window.orbit.ai.ask(result.text)
        }
        if (!cancelled) setVoiceState('listening')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        fail(message.length > 180 ? `${message.slice(0, 177)}…` : message)
      } finally {
        inFlight = false
      }
    }

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        })
      } catch (error) {
        const denied =
          error instanceof DOMException &&
          (error.name === 'NotAllowedError' || error.name === 'SecurityError')
        fail(denied ? tRef.current('ai.voiceMicDenied') : tRef.current('ai.voiceUnavailable'))
        return
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtor) {
        fail(tRef.current('ai.voiceUnavailable'))
        return
      }
      context = new AudioCtor()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      source.connect(analyser)
      const frame = new Float32Array(analyser.fftSize)
      const sampleRate = context.sampleRate
      setVoiceState('listening')

      timer = window.setInterval(() => {
        if (cancelled || !context || context.state === 'closed') return
        analyser.getFloatTimeDomainData(frame)
        let sum = 0
        for (let i = 0; i < frame.length; i++) sum += frame[i]! * frame[i]!
        const rms = Math.sqrt(sum / frame.length)
        const now = performance.now()

        if (!active) {
          noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.05) * 0.04
        }
        const threshold = Math.max(0.014, noiseFloor * 3.2)

        if (rms > threshold) {
          if (!active) {
            active = true
            voicedMs = 0
            silenceMs = 0
            segmentStart = now
            samples = []
          }
          voicedMs += TICK_MS
          silenceMs = 0
        } else if (active) {
          silenceMs += TICK_MS
        }

        if (!active) return
        for (let i = 0; i < frame.length; i++) samples.push(frame[i]!)

        if (silenceMs >= SILENCE_END_MS || now - segmentStart >= MAX_SEGMENT_MS) {
          const clip = Float32Array.from(samples)
          const speechMs = voicedMs
          active = false
          samples = []
          if (speechMs < MIN_SPEECH_MS) return
          void submit(clip, sampleRate)
        }
      }, TICK_MS)
    }

    void start()

    return () => {
      cancelled = true
      if (timer !== null) window.clearInterval(timer)
      if (errorTimer !== null) window.clearTimeout(errorTimer)
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close().catch(() => undefined)
      setVoiceState('idle')
    }
  }, [settings?.aiVoiceListening, language, setVoiceState])

  return null
}
