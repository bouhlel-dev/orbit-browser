import {
  AI_PROVIDER_PRESETS,
  resolveChatCompletionsUrl,
  type AiEvent,
  type AiMessage,
} from '@orbit/shared'
import { planDemo, type ToolCall } from './ai-demo'
import { assistantTools, BrowserToolExecutor, toolLabel, type ToolDefinition } from './ai-tools'
import type { AiSecretStore } from './ai-secrets'
import type { TabManager } from './tabs'

interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }>
  tool_call_id?: string
}

interface LlmChoiceMessage {
  content?: string | Array<{ text?: string }>
  tool_calls?: LlmMessage['tool_calls']
}

interface LlmResponse {
  choices?: Array<{ message?: LlmChoiceMessage }>
  error?: { message?: string }
}

export interface AssistantEmitter {
  (event: AiEvent): void
}

export interface AssistantDeps {
  manager: TabManager
  executor: BrowserToolExecutor
  secrets: AiSecretStore
  emit: AssistantEmitter
}

const MAX_TOOL_ROUNDS = 6
const MAX_HISTORY = 24
const MAX_TOOL_RESULT_CHARS = 12_000

let messageSeq = 0
function makeMessage(role: AiMessage['role'], content: string, action?: string): AiMessage {
  return { id: `ai-${++messageSeq}-${Date.now()}`, role, content, action, timestamp: Date.now() }
}

function parseToolArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* fall through */
  }
  return {}
}

function contentText(value: LlmChoiceMessage['content']): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map((part) => part.text ?? '').join('')
  return ''
}

export class AssistantService {
  private readonly messages: AiMessage[] = []
  private busy = false
  private controller: AbortController | null = null

  constructor(private readonly deps: AssistantDeps) {}

  get isBusy(): boolean {
    return this.busy
  }

  history(): AiMessage[] {
    return [...this.messages]
  }

  reset(): void {
    this.controller?.abort()
    this.controller = null
    this.busy = false
    this.messages.length = 0
    this.emit({ type: 'activity', activity: 'idle' })
    this.emit({ type: 'status', status: 'idle' })
    this.emit({ type: 'done' })
  }

  cancel(): void {
    this.controller?.abort()
  }

  private emit(event: AiEvent): void {
    this.deps.emit(event)
  }

  private push(message: AiMessage): void {
    this.messages.push(message)
    if (this.messages.length > MAX_HISTORY)
      this.messages.splice(0, this.messages.length - MAX_HISTORY)
    this.emit({ type: 'message', message })
  }

  private status(
    status: 'listening' | 'thinking' | 'acting' | 'replying' | 'error' | 'idle',
  ): void {
    this.emit({ type: 'status', status })
  }

  private activity(activity: 'listening' | 'thinking' | 'working' | 'speaking' | 'idle'): void {
    this.emit({ type: 'activity', activity })
  }

  async ask(prompt: string): Promise<void> {
    if (this.busy) throw new Error('The assistant is already working')
    const trimmed = prompt.trim()
    if (!trimmed) return

    this.busy = true
    this.controller = new AbortController()
    this.push(makeMessage('user', trimmed))
    this.status('listening')
    this.activity('listening')

    try {
      const settings = this.deps.manager.settings
      if (settings.aiMode === 'demo') {
        await this.runDemo(trimmed)
      } else {
        await this.runModel(trimmed)
      }
      this.status('idle')
      this.activity('idle')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const safe = this.redact(message)
      if (this.controller?.signal.aborted) {
        this.push(makeMessage('error', 'Stopped.'))
      } else {
        this.push(makeMessage('error', safe))
      }
      this.status('error')
      this.activity('idle')
    } finally {
      this.busy = false
      this.controller = null
      this.emit({ type: 'done' })
    }
  }

  private redact(text: string): string {
    const key = this.deps.secrets.get()
    return key && key.length > 4 ? text.split(key).join('[redacted]') : text
  }

  private async dispatch(call: ToolCall): Promise<string> {
    if (call.name === 'express') {
      this.emit({ type: 'expression', args: call.args })
      return 'Expression shown.'
    }
    const output = await this.deps.executor.run(call.name, call.args)
    if (!output) return `Unknown tool: ${call.name}`
    this.push(makeMessage('tool', shortText(stringify(output.result)), output.label))
    return stringify(output.result)
  }

  private async runDemo(prompt: string): Promise<void> {
    this.status('thinking')
    this.activity('thinking')
    const settings = this.deps.manager.settings
    const plan = planDemo(prompt, {
      settings,
      orbitNames: this.deps.manager.orbits.map((o) => o.name),
    })
    const outputs = []
    for (const call of plan.calls) {
      if (this.controller?.signal.aborted) return
      if (call.name !== 'express') {
        this.status('acting')
        this.activity('working')
      }
      const result = await this.dispatch(call)
      outputs.push({ label: toolLabel(call.name, call.args), result: safeParse(result) })
    }
    this.status('replying')
    this.activity('speaking')
    this.push(makeMessage('assistant', plan.reply(outputs)))
  }

  private async runModel(prompt: string): Promise<void> {
    const settings = this.deps.manager.settings
    const key = this.deps.secrets.get()
    const preset = AI_PROVIDER_PRESETS[settings.aiProvider]
    const endpoint = settings.aiEndpoint.trim() || preset.endpoint
    const model = settings.aiModel.trim() || preset.model
    if (!endpoint) throw new Error('Set an API endpoint in Settings → AI assistant.')
    if (!model) throw new Error('Set a model name in Settings → AI assistant.')
    if (settings.aiProvider !== 'ollama' && !key) {
      throw new Error('Add an API key in Settings → AI assistant, or switch to Offline demo mode.')
    }

    const snapshot = this.deps.manager.snapshot()
    const activeTab = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
    const tools = assistantTools(settings.aiPageInteraction)
    const llmMessages: LlmMessage[] = [
      {
        role: 'system',
        content: [
          'You are Orbit Assistant, a calm and concise helper with full control of the Orbit browser.',
          'Use the browser tools to fulfill requests: navigate, manage tabs and Orbits, bookmarks, history and search.',
          settings.aiPageInteraction
            ? 'Page interaction is enabled: you may read_page and use page_action (fixed click, type, scroll operations). Never invent page content; call read_page first.'
            : 'Page interaction is disabled by the user: never call read_page or page_action, and say so if asked.',
          'Call the express tool when your feeling changes to animate your visi character.',
          'Report what you actually did in one or two short sentences. Never claim an action you did not perform.',
          'Never ask for or repeat API keys or credentials.',
          `Current state: active tab ${activeTab?.title ?? 'none'} (${activeTab?.url ?? 'none'}), ` +
            `Orbits: ${snapshot.orbits.map((o) => `${o.name} [${o.id}]`).join(', ')}.`,
        ].join(' '),
      },
    ]

    const recent = this.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(0, -1)
    for (const item of recent) {
      llmMessages.push({ role: item.role as 'user' | 'assistant', content: item.content })
    }
    llmMessages.push({ role: 'user', content: prompt })

    const chatUrl = resolveChatCompletionsUrl(endpoint)
    const signal = this.controller!.signal

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      if (signal.aborted) return
      this.status(round === 0 ? 'thinking' : 'acting')
      this.activity(round === 0 ? 'thinking' : 'working')
      const message = await chatCompletion({
        url: chatUrl,
        apiKey: key,
        model,
        messages: llmMessages,
        tools,
        signal,
      })

      const calls = message.tool_calls ?? []
      if (calls.length === 0) {
        const text = contentText(message.content).trim()
        this.status('replying')
        this.activity('speaking')
        this.push(makeMessage('assistant', text || 'Done.'))
        return
      }

      llmMessages.push({
        role: 'assistant',
        content: contentText(message.content) || null,
        tool_calls: calls,
      })
      for (const call of calls) {
        if (signal.aborted) return
        this.status('acting')
        this.activity('working')
        let result: string
        try {
          result = await this.dispatch({
            name: call.function.name,
            args: parseToolArgs(call.function.arguments),
          })
        } catch (error) {
          result = `Error: ${this.redact(error instanceof Error ? error.message : String(error))}`
          this.push(makeMessage('tool', result, toolLabel(call.function.name, {})))
        }
        llmMessages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: result.slice(0, MAX_TOOL_RESULT_CHARS),
        })
      }
    }

    this.status('replying')
    this.activity('speaking')
    this.push(
      makeMessage('assistant', 'I reached the tool limit for this request. Try a smaller step.'),
    )
  }
}

function stringify(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function shortText(value: string): string {
  return value.length > 600 ? `${value.slice(0, 597)}…` : value
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

export async function chatCompletion(options: {
  url: string
  apiKey: string | null
  model: string
  messages: LlmMessage[]
  tools: ToolDefinition[]
  signal: AbortSignal
}): Promise<LlmChoiceMessage> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`
  const timeout = AbortSignal.timeout(45_000)
  const combined = AbortSignal.any([options.signal, timeout])
  const response = await fetch(options.url, {
    method: 'POST',
    headers,
    signal: combined,
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      tools: options.tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      })),
      tool_choice: 'auto',
      temperature: 0.4,
    }),
  })
  const payload = (await response.json().catch(() => null)) as LlmResponse | null
  if (!response.ok) {
    const detail = payload?.error?.message ?? `HTTP ${response.status}`
    throw new Error(`AI provider error: ${detail}`)
  }
  const message = payload?.choices?.[0]?.message
  if (!message) throw new Error('AI provider returned an empty response')
  return message
}
