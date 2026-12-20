import type { CompiledRule, CosmeticSelector } from './types'

const TYPE_ALIASES: Record<string, string[]> = {
  script: ['script'],
  stylesheet: ['stylesheet', 'css'],
  style: ['stylesheet', 'css'],
  image: ['image', 'img'],
  img: ['image', 'img'],
  media: ['media'],
  font: ['font'],
  xhr: ['xhr', 'xmlhttprequest'],
  xmlhttprequest: ['xhr', 'xmlhttprequest'],
  fetch: ['fetch'],
  ping: ['ping'],
  websocket: ['websocket', 'ws'],
  ws: ['websocket', 'ws'],
  object: ['object'],
  other: ['other'],
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compilePattern(base: string): { pattern: RegExp; hostAnchored: boolean } {
  let body = base
  const hostAnchored = body.startsWith('||')
  if (hostAnchored) body = body.slice(2)

  const endAnchor = body.endsWith('^')
  if (endAnchor) body = body.slice(0, -1)
  if (body.startsWith('|')) body = body.slice(1)
  if (body.endsWith('|')) body = body.slice(0, -1)

  let source = ''
  for (const char of body) source += char === '*' ? '.*' : escapeRegex(char)

  if (hostAnchored) {
    return { pattern: new RegExp(`(?:^|[./@])${source}(?:[/:?#]|$)`, 'i'), hostAnchored }
  }
  if (endAnchor) {
    return { pattern: new RegExp(`${source}(?:[/:?#]|$)`, 'i'), hostAnchored }
  }
  return { pattern: new RegExp(source, 'i'), hostAnchored }
}

function parseDomains(value: string): { include?: string[]; exclude?: string[] } {
  const include: string[] = []
  const exclude: string[] = []
  for (const part of value.split('|').filter(Boolean)) {
    if (part.startsWith('~')) exclude.push(part.slice(1).toLowerCase())
    else include.push(part.toLowerCase())
  }
  return {
    include: include.length ? include : undefined,
    exclude: exclude.length ? exclude : undefined,
  }
}

export function parseFilterLine(rawLine: string, listId: string): CompiledRule | null {
  let raw = rawLine.trim()
  if (!raw || raw.startsWith('!') || raw.startsWith('[')) return null
  if (raw.includes('##') || raw.includes('#@#')) return null

  let exception = false
  if (raw.startsWith('@@')) {
    exception = true
    raw = raw.slice(2)
  }

  let base = raw
  let optionPart = ''
  const optionAt = raw.lastIndexOf('$')
  if (optionAt > 0) {
    base = raw.slice(0, optionAt)
    optionPart = raw.slice(optionAt + 1)
  }
  if (!base) return null

  const { pattern, hostAnchored } = compilePattern(base)
  const rule: CompiledRule = { raw: rawLine.trim(), listId, exception, hostAnchored, pattern }

  for (const option of optionPart.split(',').filter(Boolean)) {
    const negated = option.startsWith('~')
    const name = (negated ? option.slice(1) : option).toLowerCase()
    if (name === 'third-party' || name === '3p') {
      if (!negated) rule.thirdParty = true
      continue
    }
    if (name.startsWith('domain')) {
      const value = name.slice(name.indexOf('=') + 1)
      if (value) {
        const domains = parseDomains(value)
        rule.includeDomains = domains.include
        rule.excludeDomains = domains.exclude
      }
      continue
    }
    if (name === 'all' || name === 'match-case' || name === 'important') continue

    const types = TYPE_ALIASES[name]
    if (!types) continue
    if (negated) {
      rule.excludedResourceTypes = new Set([...(rule.excludedResourceTypes ?? []), ...types])
    } else {
      rule.resourceTypes = new Set([...(rule.resourceTypes ?? []), ...types])
    }
  }

  return rule
}

export function parseCosmeticLine(
  rawLine: string,
  listId: string,
): CosmeticSelector | null {
  const marker = rawLine.indexOf('##')
  if (marker < 0) return null
  let domainsPart = rawLine.slice(0, marker).trim()
  const selector = rawLine.slice(marker + 2).trim()
  if (!selector) return null
  // If the rule contains # @ # the selector is an exception; cosmetic
  // exceptions are not applied in this milestone.
  if (domainsPart.endsWith('@')) return null
  const hosts = domainsPart.split(',').map((host) => host.trim().toLowerCase()).filter(Boolean)
  if (!hosts.length) hosts.push('')
  return hosts.map((host) => ({ host, selector, listId }))[0] ?? null
}

export function parseCosmeticSelectors(rules: string[], listId: string): CosmeticSelector[] {
  const out: CosmeticSelector[] = []
  for (const raw of rules) {
    const marker = raw.indexOf('##')
    if (marker < 0) continue
    const domainsPart = raw.slice(0, marker).trim()
    const selector = raw.slice(marker + 2).trim()
    if (!selector) continue
    if (domainsPart.endsWith('@')) continue
    const hosts = domainsPart.split(',').map((host) => host.trim().toLowerCase()).filter(Boolean)
    for (const host of hosts.length ? hosts : ['']) out.push({ host, selector, listId })
  }
  return out
}
