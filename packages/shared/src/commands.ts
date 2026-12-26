/**
 * Chrome keyboard commands.
 *
 * The mapping lives in shared code so the chrome renderer (when the UI has
 * focus) and the main process (when a web view has focus) resolve shortcuts
 * identically. `CommandName` is the allowlist the IPC layer validates against.
 */
export const COMMAND_NAMES = [
  'new-tab',
  'new-incognito-tab',
  'close-tab',
  'reload',
  'hard-reload',
  'back',
  'forward',
  'focus-omnibox',
  'jump',
  'open-home',
  'open-history',
  'open-bookmarks',
  'open-settings',
  'toggle-assistant',
  'next-tab',
  'previous-tab',
  'zoom-in',
  'zoom-out',
  'zoom-reset',
  'toggle-devtools',
  'orbit-1',
  'orbit-2',
  'orbit-3',
  'orbit-4',
  'orbit-5',
  'orbit-6',
] as const

export type CommandName = (typeof COMMAND_NAMES)[number]

/** The subset of a key event the shortcut map cares about. */
export interface ShortcutInput {
  type: string
  key: string
  control: boolean
  meta: boolean
  shift: boolean
  alt: boolean
}

/** Map a raw key event to an Orbit command (or null). */
export function shortcutFor(input: ShortcutInput): CommandName | null {
  if (input.type !== 'keyDown') return null
  const mod = input.control || input.meta
  const key = input.key.toLowerCase()

  if (mod && input.shift) {
    if (key === 'a') return 'toggle-assistant'
    if (key === 'i' || key === 'j') return 'toggle-devtools'
    if (key === 'n') return 'new-incognito-tab'
    if (key === 'r') return 'hard-reload'
    if (key === 'o') return 'open-bookmarks'
    if (key === 'tab') return 'previous-tab'
  }
  if (mod) {
    switch (key) {
      case ' ':
        return 'jump'
      case 't':
        return 'new-tab'
      case 'w':
        return 'close-tab'
      case 'l':
        return 'focus-omnibox'
      case 'r':
        return 'reload'
      case 'h':
        return 'open-history'
      case ',':
        return 'open-settings'
      case '=':
      case '+':
        return 'zoom-in'
      case '-':
        return 'zoom-out'
      case '0':
        return 'zoom-reset'
      case 'tab':
        return 'next-tab'
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
        return `orbit-${key}` as CommandName
      default:
        break
    }
  }
  if (input.alt && key === 'arrowleft') return 'back'
  if (input.alt && key === 'arrowright') return 'forward'
  if (key === 'f6') return 'focus-omnibox'
  if (key === 'f12') return 'toggle-devtools'
  return null
}
