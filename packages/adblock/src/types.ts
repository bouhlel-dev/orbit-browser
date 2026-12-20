export interface FilterList {
  id: string
  name: string
  description: string
  /** Raw Adblock Plus compatible rules, one per line. */
  rules: string[]
}

export interface FilterListMeta {
  id: string
  name: string
  description: string
  ruleCount: number
}

export type Decision = 'allow' | 'deny'

export interface MatchResult {
  blocked: boolean
  rule?: string
  listId?: string
}

export interface CosmeticSelector {
  /** Host the selector applies to; empty string means all hosts. */
  host: string
  selector: string
  listId: string
}

export interface CompiledRule {
  raw: string
  listId: string
  exception: boolean
  hostAnchored: boolean
  pattern: RegExp
  resourceTypes?: Set<string>
  excludedResourceTypes?: Set<string>
  includeDomains?: string[]
  excludeDomains?: string[]
  thirdParty?: boolean
}
