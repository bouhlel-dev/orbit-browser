import { useEffect } from 'react'
import { shortcutFor } from '@orbit/shared'

/**
 * Chrome-level shortcuts.
 *
 * These live in the renderer because Electron's `before-input-event` is not
 * emitted for synthetic/CDP input (so shortcuts would be untestable), and
 * because web views handle their own key events. Web-content shortcuts are
 * still resolved in TabManager when a native tab has focus.
 */
export function useChromeShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      const command = shortcutFor({
        type: 'keyDown',
        key: event.key,
        control: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
        alt: event.altKey,
      })
      if (!command) return
      event.preventDefault()
      event.stopPropagation()
      void window.orbit.commands.run(command)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
}
