import type { CSSProperties, ReactNode } from 'react'

export function OrbitMark({
  size = 24,
  className,
  style,
  title,
}: {
  size?: number
  className?: string
  style?: CSSProperties
  title?: string
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      className={className}
      style={style}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <circle cx="16" cy="16" r="10.6" stroke="currentColor" strokeWidth="2.6" opacity="0.92" />
      <circle cx="23.5" cy="8.5" r="3.5" fill="currentColor" />
    </svg>
  )
}

export function OrbitWordmark({ size = 24 }: { size?: number }) {
  return (
    <span className="orbit-wordmark" style={{ fontSize: size }}>
      <OrbitMark size={size * 0.92} />
      <span>orbit</span>
    </span>
  )
}

export function Icon({
  name,
  size = 20,
  filled = false,
  className,
  style,
}: {
  name: string
  size?: number
  filled?: boolean
  className?: string
  style?: CSSProperties
}) {
  return (
    <span
      aria-hidden="true"
      className={['msym', className].filter(Boolean).join(' ')}
      style={{
        fontSize: size,
        fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' ${size}`,
        ...style,
      }}
    >
      {name}
    </span>
  )
}

type ButtonVariant = 'filled' | 'tonal' | 'text' | 'outlined'

export function Button({
  children,
  variant = 'filled',
  disabled,
  onClick,
  className,
  title,
  type = 'button',
}: {
  children: ReactNode
  variant?: ButtonVariant
  disabled?: boolean
  onClick?: () => void
  className?: string
  title?: string
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      className={['m3-button', `m3-button--${variant}`, className].filter(Boolean).join(' ')}
      disabled={disabled}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  )
}

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  active,
  filled,
  size = 20,
  className,
  children,
}: {
  icon?: string
  label: string
  onClick?: () => void
  disabled?: boolean
  active?: boolean
  filled?: boolean
  size?: number
  className?: string
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={['m3-icon-button', active ? 'is-active' : '', className].filter(Boolean).join(' ')}
    >
      {icon ? <Icon name={icon} size={size} filled={filled} /> : children}
    </button>
  )
}

/**
 * A thin ring that orbits children while a page loads — Orbit's alternative to
 * a spinner. The ring is drawn as a flat accent stroke and rotates via CSS.
 */
export function OrbitProgress({
  size = 26,
  active,
  children,
  className,
}: {
  size?: number
  active: boolean
  children?: ReactNode
  className?: string
}) {
  return (
    <span
      className={['orbit-progress', active ? 'is-active' : '', className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
    >
      {children}
      <span className="orbit-progress__ring" aria-hidden="true" />
    </span>
  )
}
