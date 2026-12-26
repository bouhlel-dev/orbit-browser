import { useEffect, useRef } from 'react'
import { useLanguage, useOrbit, useT } from '../state'

const TARGET_RATE = 16_000
const TICK_MS = 20
/** ~85 ms at 48 kHz: longer than TICK_MS so successive analyser reads overlap with no gaps. */
const ANALYSER_FFT = 4096
const MIN_SPEECH_MS = 250
const PREROLL_MS = 160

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

  // Box-average decimation: a light low-pass before downsampling avoids aliasing.
  const ratio = sourceRate / TARGET_RATE
  for (let i = 0; i < length; i++) {
    const start = i * ratio
    const end = (i + 1) * ratio
    let sum = 0
    for (let j = Math.floor(start); j < Math.ceil(end); j++) {
      const weight = Math.min(end, j + 1) - Math.max(start, j)
      sum += (samples[j] ?? 0) * weight
    }
    const value = sum / ratio
    const clamped = Math.max(-1, Math.min(1, value))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
  }

  let binary = ''
  for (let i = 0; i < wav.length; i += 0x8000) {
    binary += String.fromCharCode(...wav.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function joinChunks(chunks: Float32Array[], totalSamples: number): Float32Array {
  const joined = new Float32Array(totalSamples)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined
}

/**
 * Continuous microphone listener. Captures contiguous audio with an adaptive VAD
 * and short pre-roll, encodes 16 kHz PCM WAV in the renderer, and hands it to the
 * main process for transcription (where the API key and offline recognizer live).
 */
export function AssistantVoiceListener() {
  const settings = useOrbit((state) => state.snapshot?.settings)
  const setVoiceState = useOrbit((state) => state.setVoiceState)
  const t = useT()
  const uiLanguage = useLanguage()
  const tRef = useRef(t)
  tRef.current = t
  const assistantBusyRef = useRef(false)
  const voicePreference = settings?.aiVoiceLanguage ?? 'auto'
  const language =
    voicePreference === 'en' || voicePreference === 'fr' || voicePreference === 'ja'
      ? voicePreference
      : uiLanguage
  const cloudStt = settings?.aiMode === 'byok' && settings?.aiProvider !== 'ollama'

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

    const silenceEndMs = cloudStt ? 650 : 520
    const maxSegmentMs = cloudStt ? 15_000 : 10_000
    let cancelled = false
    let stream: MediaStream | null = null
    let context: AudioContext | null = null
    let timer: number | null = null
    let errorTimer: number | null = null
    let inFlight = false
    let noiseFloor = 0.005
    let active = false
    let voicedMs = 0
    let silenceMs = 0
    let segmentStart = 0
    let chunks: Float32Array[] = []
    let chunkSamples = 0
    let preroll: Float32Array[] = []
    let prerollSamples = 0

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
      analyser.fftSize = ANALYSER_FFT
      source.connect(analyser)
      const frame = new Float32Array(analyser.fftSize)
      const sampleRate = context.sampleRate
      const maxPrerollSamples = Math.round((PREROLL_MS / 1000) * sampleRate)
      let lastTickAt = performance.now()
      setVoiceState('listening')

      timer = window.setInterval(() => {
        if (cancelled || !context || context.state === 'closed') return
        analyser.getFloatTimeDomainData(frame)
        const now = performance.now()
        const elapsed = Math.max(1, now - lastTickAt)
        lastTickAt = now
        // Take exactly the samples captured since the last tick from the tail of
        // the overlapping analyser buffer so no audio is dropped between ticks.
        const take = Math.min(frame.length, Math.round((elapsed / 1000) * sampleRate))
        const chunk = frame.subarray(frame.length - take)
        let sum = 0
        for (let i = 0; i < chunk.length; i++) sum += chunk[i]! * chunk[i]!
        const rms = Math.sqrt(sum / chunk.length)

        if (!active) {
          noiseFloor = noiseFloor * 0.995 + Math.min(rms, 0.05) * 0.005
          preroll.push(Float32Array.from(chunk))
          prerollSamples += chunk.length
          while (preroll.length > 1 && prerollSamples > maxPrerollSamples) {
            prerollSamples -= preroll.shift()!.length
          }
        }
        const threshold = Math.max(0.008, noiseFloor * 2.5)

        if (rms > threshold) {
          if (!active) {
            active = true
            voicedMs = 0
            silenceMs = 0
            segmentStart = now
            chunks = preroll.slice()
            chunkSamples = prerollSamples
            preroll = []
            prerollSamples = 0
          }
          voicedMs += elapsed
          silenceMs = 0
        } else if (active) {
          silenceMs += elapsed
        }

        if (!active) return
        chunks.push(Float32Array.from(chunk))
        chunkSamples += chunk.length

        if (silenceMs >= silenceEndMs || now - segmentStart >= maxSegmentMs) {
          const clip = joinChunks(chunks, chunkSamples)
          const speechMs = voicedMs
          active = false
          chunks = []
          chunkSamples = 0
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
  }, [settings?.aiVoiceListening, language, cloudStt, setVoiceState])

  return null
}
