import { createServer, type IncomingMessage, type Server } from 'node:http'
import { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, type Settings } from '@orbit/shared'
import { transcribeAudio } from './ai-stt'

// Windows SAPI fallback starts a PowerShell process; cold CI runners can take >5s.
vi.setConfig({ testTimeout: 25_000 })

const servers: Server[] = []
const TEST_KEY = 'test-secret-orbit-key-12345'

function makeWav(seconds = 1, sampleRate = 16_000): Buffer {
  const samples = sampleRate * seconds
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + samples * 2, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(samples * 2, 40)
  return buf
}

async function startServer(
  handler: (req: IncomingMessage, body: Buffer) => { status: number; body: string },
): Promise<{
  url: string
  requests: Array<{ headers: IncomingMessage['headers']; body: Buffer }>
}> {
  const requests: Array<{ headers: IncomingMessage['headers']; body: Buffer }> = []
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      requests.push({ headers: req.headers, body })
      const reply = handler(req, body)
      res.writeHead(reply.status, { 'content-type': 'application/json' })
      res.end(reply.body)
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/v1beta/openai/`, requests }
}

afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

describe('transcribeAudio', () => {
  it('rejects malformed or oversized audio clips', async () => {
    const settings: Settings = { ...defaultSettings, aiMode: 'demo' }
    await expect(
      transcribeAudio({ audioBase64: 'not-base64!!!', language: 'en', settings, apiKey: null }),
    ).rejects.toThrow()
    await expect(
      transcribeAudio({
        audioBase64: Buffer.alloc(100).toString('base64'),
        language: 'en',
        settings,
        apiKey: null,
      }),
    ).rejects.toThrow('PCM WAV')
    await expect(
      transcribeAudio({
        audioBase64: Buffer.alloc(800_000).toString('base64'),
        language: 'en',
        settings,
        apiKey: null,
      }),
    ).rejects.toThrow('Audio clip')
    const wrongHeader = Buffer.alloc(100)
    wrongHeader.write('NOPE', 0, 'ascii')
    wrongHeader.write('WAVE', 8, 'ascii')
    await expect(
      transcribeAudio({
        audioBase64: wrongHeader.toString('base64'),
        language: 'en',
        settings,
        apiKey: null,
      }),
    ).rejects.toThrow('PCM WAV')
  })

  it('transcribes with Gemini using the main-process key and cleans the transcript', async () => {
    const { url, requests } = await startServer(() => ({
      status: 200,
      body: JSON.stringify({
        candidates: [{ content: { parts: [{ text: '"Open Wikipedia"' }] } }],
      }),
    }))
    const settings: Settings = {
      ...defaultSettings,
      aiMode: 'byok',
      aiProvider: 'gemini',
      aiEndpoint: url,
    }
    const result = await transcribeAudio({
      audioBase64: makeWav().toString('base64'),
      language: 'en',
      settings,
      apiKey: TEST_KEY,
    })
    expect(result).toEqual({ text: 'Open Wikipedia', source: 'gemini' })
    expect(requests).toHaveLength(1)
    expect(requests[0]!.headers['x-goog-api-key']).toBe(TEST_KEY)
    const body = requests[0]!.body.toString('utf8')
    expect(body).toContain('"mime_type":"audio/wav"')
    expect(body).toContain('verbatim in English')
    expect(result.text).not.toContain(TEST_KEY)
  })

  it('transcribes through an OpenAI-compatible audio endpoint', async () => {
    const { url, requests } = await startServer(() => ({
      status: 200,
      body: JSON.stringify({ text: 'Search for rust' }),
    }))
    const settings: Settings = {
      ...defaultSettings,
      aiMode: 'byok',
      aiProvider: 'openai',
      aiEndpoint: url,
    }
    const result = await transcribeAudio({
      audioBase64: makeWav().toString('base64'),
      language: 'en',
      settings,
      apiKey: TEST_KEY,
    })
    expect(result).toEqual({ text: 'Search for rust', source: 'openai' })
    expect(requests[0]!.headers.authorization).toBe(`Bearer ${TEST_KEY}`)
    const body = requests[0]!.body.toString('utf8')
    expect(body).toContain('name="model"')
    expect(body).toContain('whisper-1')
    expect(body).toContain('name="language"')
    expect(body).toContain('name="temperature"')
    expect(body).toContain('name="prompt"')
    expect(body).toContain('Wikipedia')
    expect(body).toContain('orbit-voice.wav')
  })

  it('redacts the API key from transcription errors', async () => {
    const { url } = await startServer(() => ({
      status: 403,
      body: JSON.stringify({ error: { message: `Bad key ${TEST_KEY}` } }),
    }))
    const settings: Settings = {
      ...defaultSettings,
      aiMode: 'byok',
      aiProvider: 'gemini',
      aiEndpoint: url,
    }
    await expect(
      transcribeAudio({
        audioBase64: makeWav().toString('base64'),
        language: 'en',
        settings,
        apiKey: TEST_KEY,
      }),
    ).rejects.not.toContain(TEST_KEY)
  })

  it('surfaces a redacted provider error when the offline fallback hears no speech', async () => {
    const { url } = await startServer(() => ({
      status: 503,
      body: JSON.stringify({ error: { message: `unavailable for ${TEST_KEY}` } }),
    }))
    const settings: Settings = {
      ...defaultSettings,
      aiMode: 'byok',
      aiProvider: 'gemini',
      aiEndpoint: url,
    }
    await expect(
      transcribeAudio({
        audioBase64: makeWav().toString('base64'),
        language: 'en',
        settings,
        apiKey: TEST_KEY,
      }),
    ).rejects.toThrow('Gemini transcription failed: unavailable for [redacted]')
  })

  it('works offline in demo mode without any API key', async () => {
    const result = await transcribeAudio({
      audioBase64: makeWav().toString('base64'),
      language: 'en',
      settings: { ...defaultSettings, aiMode: 'demo' },
      apiKey: null,
    })
    expect(result.source).toBe('windows')
    expect(result.text).toBe('')
  })
})
