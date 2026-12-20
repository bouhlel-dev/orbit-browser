export interface NativeCore {
  normalizeInputJs(input: string, searchTemplate: string, allowFile?: boolean): {
    kind: string
    url: string
    query?: string | null
  }
  foldTextJs(value: string): string
  fuzzyScoreJs(query: string, text: string): number
  buildSuggestionsJs(
    query: string,
    sources: Array<{
      kind: string
      title: string
      url: string
      visitedAt?: number | null
      visitCount?: number | null
      faviconUrl?: string | null
      id?: string | null
    }>,
    searchUrlTemplate: string,
    limit: number,
    nowMs: number
  ): Array<{
    id: string
    kind: string
    title: string
    url: string
    subtitle?: string | null
    faviconUrl?: string | null
    score: number
  }>
}

let cached: NativeCore | null | undefined

const globalRequire = (globalThis as unknown as { require?: (id: string) => unknown }).require

function tryRequire(name: string): unknown {
  try {
    // Node/Electron main process provides require; bundlers may tree-shake this.
    if (typeof globalRequire === 'function') return globalRequire(name)
  } catch {
    // ignore
  }
  return undefined
}

export function loadNative(): NativeCore | null {
  if (cached !== undefined) return cached
  const candidates = ['@orbit/core-native', '../../crates/orbit-napi']
  for (const name of candidates) {
    const mod = tryRequire(name) as NativeCore | undefined
    if (mod && typeof mod.foldTextJs === 'function') {
      cached = mod
      return cached
    }
  }
  cached = null
  return cached
}


