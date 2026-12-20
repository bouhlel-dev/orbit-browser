import { schemeFor, schemeToCssVars, type ThemeMode } from './tokens'

/**
 * Apply an M3 scheme to the document. Components only read CSS custom
 * properties, so switching themes never re-renders the tree.
 */
export function applyTheme(mode: ThemeMode, seed?: string): void {
  const root = document.documentElement
  const scheme = schemeFor(seed, mode)
  root.dataset.theme = mode
  root.style.colorScheme = mode === 'light' ? 'light' : 'dark'
  for (const [name, value] of Object.entries(schemeToCssVars(scheme))) {
    root.style.setProperty(name, value)
  }
  if (seed) root.style.setProperty('--orbit-seed', seed)
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}
