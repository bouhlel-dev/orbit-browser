/**
 * Orbit design tokens.
 *
 * All colours derive from Material Color Utilities at runtime: no component
 * ever hard-codes a hex value. The seed is deep-space indigo/violet; the full
 * M3 role set is generated for light, dark and Eclipse (true-black) modes.
 */
import {
  argbFromHex,
  hexFromArgb,
  themeFromSourceColor,
  type Scheme as McuScheme,
} from '@material/material-color-utilities'
import { SEED_COLOR, workspaceAccents, accentById } from '@orbit/shared'

export type ThemeMode = 'light' | 'dark' | 'eclipse'

export { SEED_COLOR, workspaceAccents, accentById }
export type { WorkspaceAccent } from '@orbit/shared'

/** M3 colour roles that Orbit exposes as CSS custom properties. */
export const colorRoles = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'onSurface',
  'surfaceVariant',
  'onSurfaceVariant',
  'outline',
  'outlineVariant',
  'shadow',
  'scrim',
  'inverseSurface',
  'inverseOnSurface',
  'inversePrimary',
  'surfaceDim',
  'surfaceBright',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
] as const

export type ColorRole = (typeof colorRoles)[number]
export type Scheme = Record<ColorRole, string>

const schemeCache = new Map<string, Scheme>()

function blend(a: string, b: string, ratio: number): string {
  const pa = argb(a)
  const pb = argb(b)
  const mix = (ca: number, cb: number) => Math.round(ca + (cb - ca) * ratio)
  return hex((mix(pa[0], pb[0]) << 16) | (mix(pa[1], pb[1]) << 8) | mix(pa[2], pb[2]))
}

function argb(hexColor: string): [number, number, number] {
  const n = argbFromHex(hexColor)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

function hex(rgb: number): string {
  return `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`
}

const eclipseSurface: Partial<Scheme> = {
  surface: '#000000',
  surfaceDim: '#000000',
  surfaceContainerLowest: '#000000',
  surfaceContainerLow: '#050407',
  surfaceContainer: '#0A090D',
  surfaceContainerHigh: '#100F14',
  surfaceContainerHighest: '#16151B',
  surfaceBright: '#1E1D24',
}

/**
 * Resolve a full colour scheme. The Eclipse mode takes the dark tonal palette
 * and remaps the surface family to true black for OLED panels.
 */
export function schemeFor(
  seed: string = SEED_COLOR,
  mode: ThemeMode = 'light',
  contrastLevel = 0,
): Scheme {
  const key = `${seed}:${mode}:${contrastLevel}`
  const cached = schemeCache.get(key)
  if (cached) return cached

  const theme = themeFromSourceColor(argbFromHex(seed), [])
  const mcu: McuScheme = mode === 'light' ? theme.schemes.light : theme.schemes.dark
  const raw = mcu.toJSON() as Record<string, number>

  const roles = {} as Scheme
  for (const role of colorRoles) {
    const value = raw[role]
    roles[role] = value !== undefined ? hexFromArgb(value) : fallback(role, roles)
  }

  // Containers and dim/bright tones are stable across MCU versions; derive
  // them from the surface + onSurface pair when the library omits them.
  if (mode === 'light') {
    roles.surfaceContainerLowest = '#ffffff'
    roles.surfaceContainerLow = blend(roles.surface, roles.onSurface, 0.03)
    roles.surfaceContainer = blend(roles.surface, roles.onSurface, 0.055)
    roles.surfaceContainerHigh = blend(roles.surface, roles.onSurface, 0.085)
    roles.surfaceContainerHighest = blend(roles.surface, roles.onSurface, 0.12)
    roles.surfaceDim = blend(roles.surface, roles.onSurface, 0.08)
    roles.surfaceBright = roles.surface
  } else {
    roles.surfaceContainerLowest = blend(roles.surface, '#000000', 0.25)
    roles.surfaceContainerLow = blend(roles.surface, roles.onSurface, 0.05)
    roles.surfaceContainer = blend(roles.surface, roles.onSurface, 0.08)
    roles.surfaceContainerHigh = blend(roles.surface, roles.onSurface, 0.12)
    roles.surfaceContainerHighest = blend(roles.surface, roles.onSurface, 0.18)
    roles.surfaceDim = blend(roles.surface, '#000000', 0.3)
    roles.surfaceBright = blend(roles.surface, roles.onSurface, 0.26)
  }

  if (mode === 'eclipse') Object.assign(roles, eclipseSurface)

  schemeCache.set(key, roles)
  return roles
}

function fallback(role: string, roles: Partial<Scheme>): string {
  switch (role) {
    case 'surfaceDim':
      return roles.surface ?? '#fef7ff'
    case 'surfaceBright':
      return roles.surface ?? '#141218'
    case 'surfaceContainerLowest':
      return '#ffffff'
    default:
      return roles.surface ?? '#fef7ff'
  }
}

export interface AccentRoles {
  /** Saturated accent used for rings, focus glow and 1px outlines. */
  accent: string
  onAccent: string
  /** Tonal fill for selected states. */
  container: string
  onContainer: string
  /** A barely-tinted surface used for the tab strip. */
  wash: string
}

const accentCache = new Map<string, AccentRoles>()

export function accentRoles(seed: string, mode: ThemeMode): AccentRoles {
  const key = `${seed}:${mode}`
  const cached = accentCache.get(key)
  if (cached) return cached

  const theme = themeFromSourceColor(argbFromHex(seed))
  const scheme = mode === 'light' ? theme.schemes.light : theme.schemes.dark
  const raw = scheme.toJSON() as Record<string, number>
  const accent = hexFromArgb(raw.primary!)
  const container = hexFromArgb(raw.primaryContainer!)
  const onAccent = hexFromArgb(raw.onPrimary!)
  const onContainer = hexFromArgb(raw.onPrimaryContainer!)
  const surface = mode === 'light' ? '#FFFBFE' : mode === 'eclipse' ? '#000000' : '#141218'
  const wash = blend(surface, accent, mode === 'light' ? 0.06 : 0.12)

  const result = { accent, onAccent, container, onContainer, wash }
  accentCache.set(key, result)
  return result
}

/** Convert a scheme into `--md-sys-color-*` declarations for a CSS rule. */
export function schemeToCssVars(scheme: Scheme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const role of colorRoles) {
    vars[`--md-sys-color-${kebab(role)}`] = scheme[role]
  }
  return vars
}

export function kebab(value: string): string {
  return value.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
}

/** WCAG 2.1 helpers, used by the design contrast tests. */
export function relativeLuminance(color: string): number {
  const [r, g, b] = argb(color).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const [light, dark] = la >= lb ? [la, lb] : [lb, la]
  return (light + 0.05) / (dark + 0.05)
}
