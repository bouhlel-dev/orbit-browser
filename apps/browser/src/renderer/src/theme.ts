import { useEffect, useMemo, useState } from 'react'
import {
  accentById,
  accentRoles,
  applyTheme,
  type AccentRoles,
  type ThemeMode,
} from '@orbit/ui-theme'
import { useOrbit, useLanguage } from './state'

export function useSystemDark(): boolean {
  const [dark, setDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  )
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (event: MediaQueryListEvent) => setDark(event.matches)
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }, [])
  return dark
}

export function useThemeMode(): ThemeMode {
  const preference = useOrbit((state) => state.snapshot?.settings.theme ?? 'system')
  const systemDark = useSystemDark()
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

/**
 * Expose the active workspace accent as CSS variables and return the palette
 * used by the rail and toolbar glows.
 */
export function useAccent(): AccentRoles & { seed: string; mode: ThemeMode } {
  const mode = useThemeMode()
  const snapshot = useOrbit((state) => state.snapshot)
  const orbit = snapshot?.orbits.find((entry) => entry.id === snapshot.activeOrbitId)
  const seed = orbit?.seed ?? accentById('nova').seed
  return useMemo(() => ({ ...accentRoles(seed, mode), seed, mode }), [seed, mode])
}

export function useOrbitAccent(seed: string, mode: ThemeMode): AccentRoles {
  return useMemo(() => accentRoles(seed, mode), [seed, mode])
}

/**
 * Apply tokens to the document and keep `lang` + the window title in sync.
 * Returns the resolved mode for callers that need it.
 */
export function useApplyAppearance(): { mode: ThemeMode; language: string } {
  const mode = useThemeMode()
  const language = useLanguage()
  const snapshot = useOrbit((state) => state.snapshot)
  const glass = snapshot?.settings.glass ?? 'fog'

  useEffect(() => {
    applyTheme(mode)
  }, [mode])

  useEffect(() => {
    document.documentElement.dataset.glass = glass
  }, [glass])

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const activeOrbit = snapshot?.orbits.find((orbit) => orbit.id === snapshot.activeOrbitId)
  useEffect(() => {
    document.title = activeOrbit?.name ? `${activeOrbit.name} — Orbit` : 'Orbit'
  }, [activeOrbit])

  return { mode, language }
}
