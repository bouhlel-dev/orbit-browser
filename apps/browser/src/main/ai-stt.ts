import { execFile } from 'node:child_process'
import { writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { AI_PROVIDER_PRESETS, type AiTranscription, type Settings } from '@orbit/shared'

const execFileAsync = promisify(execFile)

/** ~22 seconds of 16 kHz 16-bit mono PCM plus the WAV header. */
const MAX_WAV_BYTES = 720_000

/**
 * Windows offline speech recognition via built-in .NET System.Speech.
 * Runs in a short-lived PowerShell process with a bounded WAV file; no
 * network, no API key and no native Electron addon required.
 */
const SAPI_SCRIPT = `param(
  [Parameter(Mandatory=$true)][string]$WavPath,
  [string]$Culture = 'en-US'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$engines = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
$selected = $null
foreach ($engineInfo in $engines) {
  if ($engineInfo.Culture.Name -eq $Culture) { $selected = $engineInfo; break }
}
if ($null -eq $selected) {
  foreach ($engineInfo in $engines) {
    if ($engineInfo.Culture.Name -eq 'en-US') { $selected = $engineInfo; break }
  }
}
if ($null -eq $selected) { exit 0 }
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($selected)
$engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
$engine.SetInputToWaveFile($WavPath)
$result = $engine.Recognize()
if ($null -ne $result) { Write-Output $result.Text }
$engine.Dispose()
`

const SAPI_CULTURES: Record<'en' | 'fr' | 'ja', string> = {
  en: 'en-US',
  fr: 'fr-FR',
  ja: 'ja-JP',
}

const LANGUAGE_NAMES: Record<'en' | 'fr' | 'ja', string> = {
  en: 'English',
  fr: 'French',
  ja: 'Japanese',
}

const STT_HINTS: Record<'en' | 'fr' | 'ja', string> = {
  en: 'Orbit, Orbito, open, search, new tab, close tab, bookmarks, history, Wikipedia, YouTube, GitHub.',
  fr: 'Orbit, Orbito, ouvrir, rechercher, nouvel onglet, fermer l’onglet, favoris, historique, Wikipédia, YouTube, GitHub.',
  ja: 'Orbit, Orbito, 開いて, 検索, 新しいタブ, タブを閉じる, ブックマーク, 履歴, Wikipedia, YouTube, GitHub。',
}

export interface TranscribeOptions {
  audioBase64: string
  language: 'en' | 'fr' | 'ja'
  settings: Settings
  apiKey: string | null
}

function decodeWav(audioBase64: string): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
    throw new Error('Invalid audio encoding')
  }
  const buffer = Buffer.from(audioBase64, 'base64')
  if (buffer.length < 44 || buffer.length > MAX_WAV_BYTES) {
    throw new Error('Audio clip must be between 0.5 and 22 seconds')
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Expected a PCM WAV audio clip')
  }
  return buffer
}

function redactKey(text: string, apiKey: string | null): string {
  return apiKey && apiKey.length > 4 ? text.split(apiKey).join('[redacted]') : text
}

function cleanTranscript(text: string): string {
  return text
    .replace(/^\s*["'`]+|["'`]+\s*$/g, '')
    .replace(/^\s*(transcript|transcription)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000)
}

async function transcribeGemini(
  audioBase64: string,
  model: string,
  apiKey: string,
  endpoint: string,
  language: 'en' | 'fr' | 'ja',
  signal: AbortSignal,
): Promise<string> {
  const base = (endpoint.trim() || AI_PROVIDER_PRESETS.gemini.endpoint)
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/openai$/, '')
    .replace(/\/chat\/completions$/, '')
  const chosenModel = model.trim() || AI_PROVIDER_PRESETS.gemini.model
  const url = `${base}/models/${encodeURIComponent(chosenModel)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Transcribe the spoken words in this audio verbatim in ${LANGUAGE_NAMES[language]}. This is a voice command for a web browser; common terms include ${STT_HINTS[language]} Keep proper nouns and technical terms exactly as spoken. Return only the transcript, without quotes, labels, or commentary. If there is no speech, return an empty string.`,
            },
            { inline_data: { mime_type: 'audio/wav', data: audioBase64 } },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
  })
  const payload = (await response.json().catch(() => null)) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    error?: { message?: string }
  } | null
  if (!response.ok) {
    throw new Error(
      `Gemini transcription failed: ${payload?.error?.message ?? `HTTP ${response.status}`}`,
    )
  }
  const parts = payload?.candidates?.[0]?.content?.parts ?? []
  return cleanTranscript(parts.map((part) => part.text ?? '').join(''))
}

async function transcribeOpenAiCompatible(
  buffer: Buffer,
  settings: Settings,
  apiKey: string | null,
  language: 'en' | 'fr' | 'ja',
  signal: AbortSignal,
): Promise<string> {
  const preset = AI_PROVIDER_PRESETS[settings.aiProvider]
  const base = (settings.aiEndpoint.trim() || preset.endpoint)
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/, '')
  if (!base) throw new Error('Set an STT endpoint in Settings → AI assistant.')
  const url = `${base}/audio/transcriptions`
  const model = /whisper|transcribe/i.test(settings.aiModel) ? settings.aiModel.trim() : 'whisper-1'
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(buffer)], { type: 'audio/wav' }), 'orbit-voice.wav')
  form.append('model', model)
  form.append('language', language)
  form.append('temperature', '0')
  form.append('prompt', STT_HINTS[language])
  const response = await fetch(url, {
    method: 'POST',
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    body: form,
  })
  const payload = (await response.json().catch(() => null)) as {
    text?: string
    error?: { message?: string }
  } | null
  if (!response.ok) {
    throw new Error(`Transcription failed: ${payload?.error?.message ?? `HTTP ${response.status}`}`)
  }
  return cleanTranscript(payload?.text ?? '')
}

async function transcribeWindowsOffline(
  buffer: Buffer,
  language: 'en' | 'fr' | 'ja',
  signal: AbortSignal,
): Promise<AiTranscription> {
  const id = `orbit-voice-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const scriptPath = join(tmpdir(), `${id}.ps1`)
  const wavPath = join(tmpdir(), `${id}.wav`)
  const tempFiles = [scriptPath, wavPath]
  try {
    await writeFile(scriptPath, SAPI_SCRIPT, 'utf8')
    await writeFile(wavPath, buffer)
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-WavPath',
        wavPath,
        '-Culture',
        SAPI_CULTURES[language],
      ],
      { timeout: 20_000, maxBuffer: 64 * 1024, signal },
    )
    return { text: cleanTranscript(stdout), source: 'windows' }
  } finally {
    for (const file of tempFiles) {
      await unlink(file).catch(() => undefined)
    }
  }
}

/** Transcribe one bounded voice clip. The API key never leaves the main process. */
export async function transcribeAudio(
  options: TranscribeOptions,
  signal: AbortSignal = new AbortController().signal,
): Promise<AiTranscription> {
  const buffer = decodeWav(options.audioBase64)
  const { settings, apiKey, language } = options
  const useCloud =
    settings.aiMode === 'byok' &&
    settings.aiProvider !== 'ollama' &&
    Boolean(apiKey) &&
    (settings.aiProvider !== 'custom' || Boolean(settings.aiEndpoint.trim()))
  const isGemini =
    settings.aiProvider === 'gemini' ||
    settings.aiEndpoint.includes('generativelanguage.googleapis.com')

  let cloudError: string | null = null
  if (useCloud) {
    try {
      const text = isGemini
        ? await transcribeGemini(
            options.audioBase64,
            settings.aiModel,
            apiKey!,
            settings.aiEndpoint,
            language,
            signal,
          )
        : await transcribeOpenAiCompatible(buffer, settings, apiKey, language, signal)
      if (text) return { text, source: isGemini ? 'gemini' : 'openai' }
      cloudError = 'no speech detected'
    } catch (error) {
      cloudError = redactKey(error instanceof Error ? error.message : String(error), apiKey)
    }
  }

  if (process.platform === 'win32') {
    const offline = await transcribeWindowsOffline(buffer, language, signal)
    if (offline.text) return offline
    if (cloudError) throw new Error(cloudError)
    return offline
  }

  throw new Error(
    cloudError
      ? `Voice transcription failed: ${cloudError}`
      : 'Voice transcription needs an API key in Settings → AI assistant, or Windows offline speech recognition.',
  )
}
