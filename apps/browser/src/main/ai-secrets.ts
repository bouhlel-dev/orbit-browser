import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { safeStorage } from 'electron'
import type { AiKeyStatus } from '@orbit/shared'

/** `electron` resolves to a path string when imported outside Electron (unit tests). */
const storage = typeof safeStorage === 'object' && safeStorage !== null ? safeStorage : null

/**
 * Main-process-only credential store. The key lives in its own file outside
 * `orbit.db` so it can never be serialised into `BrowserSnapshot` (which also
 * carries `Settings` to the chrome renderer). When OS encryption is available
 * (DPAPI on Windows, Keychain on macOS, libsecret on Linux) the value is
 * encrypted with Electron's `safeStorage`.
 */
export class AiSecretStore {
  private readonly encrypted: boolean = Boolean(storage?.isEncryptionAvailable?.())

  constructor(private readonly file: string) {}

  status(): AiKeyStatus {
    return { available: this.read() !== null, encrypted: this.encrypted }
  }

  get(): string | null {
    return this.read()
  }

  set(apiKey: string): AiKeyStatus {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      this.clear()
      return this.status()
    }
    const value =
      this.encrypted && storage
        ? `enc:${storage.encryptString(trimmed).toString('base64')}`
        : `raw:${Buffer.from(trimmed, 'utf8').toString('base64')}`
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, value, 'utf8')
    return this.status()
  }

  clear(): AiKeyStatus {
    if (existsSync(this.file)) unlinkSync(this.file)
    return this.status()
  }

  private read(): string | null {
    if (!existsSync(this.file)) return null
    try {
      const raw = readFileSync(this.file, 'utf8').trim()
      if (raw.startsWith('enc:')) {
        return storage?.decryptString?.(Buffer.from(raw.slice(4), 'base64')) ?? null
      }
      if (raw.startsWith('raw:')) {
        return Buffer.from(raw.slice(4), 'base64').toString('utf8')
      }
      return null
    } catch {
      return null
    }
  }
}
