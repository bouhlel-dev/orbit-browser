import { describe, expect, it } from 'vitest'
import {
  accentRoles,
  colorRoles,
  contrastRatio,
  kebab,
  schemeFor,
  schemeToCssVars,
  type ThemeMode,
} from './tokens'

const MODES: ThemeMode[] = ['light', 'dark', 'eclipse']

describe('schemeFor', () => {
  it('produces every M3 role as a hex colour', () => {
    for (const mode of MODES) {
      const scheme = schemeFor(undefined, mode)
      for (const role of colorRoles) {
        expect(scheme[role], `${role} in ${mode}`).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })

  it('meets WCAG AA for primary text on surfaces', () => {
    for (const mode of MODES) {
      const scheme = schemeFor(undefined, mode)
      expect(
        contrastRatio(scheme.surface, scheme.onSurface),
        `onSurface in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(scheme.surface, scheme.onSurfaceVariant),
        `onSurfaceVariant in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(scheme.primary, scheme.onPrimary),
        `onPrimary in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(scheme.primaryContainer, scheme.onPrimaryContainer),
        `onPrimaryContainer in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(scheme.error, scheme.onError),
        `onError in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('remaps surfaces to true black for Eclipse', () => {
    const scheme = schemeFor(undefined, 'eclipse')
    expect(scheme.surface).toBe('#000000')
    expect(scheme.surfaceContainerLowest).toBe('#000000')
  })

  it('caches identical requests', () => {
    expect(schemeFor(undefined, 'dark')).toBe(schemeFor(undefined, 'dark'))
  })
})

describe('accentRoles', () => {
  it('keeps accent text readable in every mode', () => {
    for (const mode of MODES) {
      const accent = accentRoles('#5B4BD6', mode)
      expect(
        contrastRatio(accent.accent, accent.onAccent),
        `accent in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(accent.container, accent.onContainer),
        `container in ${mode}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('schemeToCssVars', () => {
  it('emits kebab-case custom properties for every role', () => {
    const vars = schemeToCssVars(schemeFor(undefined, 'light'))
    expect(vars['--md-sys-color-primary']).toBeTruthy()
    expect(vars['--md-sys-color-on-surface-variant']).toBeTruthy()
    expect(vars['--md-sys-color-surface-container-highest']).toBeTruthy()
    expect(Object.keys(vars)).toHaveLength(colorRoles.length)
  })

  it('kebab-cases camelCase role names', () => {
    expect(kebab('onSurfaceVariant')).toBe('on-surface-variant')
    expect(kebab('surface')).toBe('surface')
  })
})
