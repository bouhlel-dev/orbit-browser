import { useEffect, useRef, type ReactNode } from 'react'

export function Popover({
  open,
  onClose,
  children,
  align = 'end',
  label,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  align?: 'start' | 'end' | 'center'
  label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (ref.current?.contains(target)) return
      if (target?.closest('[data-popover-trigger]')) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div ref={ref} className={`popover popover--${align}`} role="dialog" aria-label={label}>
      {children}
    </div>
  )
}

export interface MenuItem {
  icon?: string
  label: string
  onSelect: () => void
  disabled?: boolean
  checked?: boolean
  danger?: boolean
  separatorBefore?: boolean
  /** A colour dot shown instead of an icon (used for Orbits). */
  swatch?: string
}

export function MenuPanel({ items }: { items: MenuItem[] }) {
  return (
    <div className="menu-panel" role="menu">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className={[
            'menu-item',
            item.danger ? 'is-danger' : '',
            item.separatorBefore ? 'has-separator' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          disabled={item.disabled}
          onClick={item.onSelect}
        >
          <span className="menu-item__icon">
            {item.checked ? (
              <span className="msym">check</span>
            ) : item.swatch ? (
              <span className="menu-item__swatch" style={{ background: item.swatch }} />
            ) : item.icon ? (
              <span className="msym">{item.icon}</span>
            ) : null}
          </span>
          <span className="menu-item__label">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

export function ContextMenu({
  x,
  y,
  onClose,
  items,
}: {
  x: number
  y: number
  onClose: () => void
  items: MenuItem[]
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{
        left: Math.min(x, window.innerWidth - 240),
        top: Math.min(y, window.innerHeight - 260),
      }}
      role="menu"
    >
      <MenuPanel items={items} />
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  cancelLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const confirmRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open) confirmRef.current?.focus()
  }, [open])

  if (!open) return null
  return (
    <div className="scrim" onMouseDown={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 className="dialog__title">{title}</h2>
        <p className="dialog__body">{body}</p>
        <div className="dialog__actions">
          <button type="button" className="m3-button m3-button--text" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`m3-button ${danger ? 'm3-button--danger' : 'm3-button--filled'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )

  const move = (index: number) => {
    const option = options[index]
    if (!option) return
    onChange(option.value)
    refs.current[index]?.focus()
  }

  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        const last = options.length - 1
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(selectedIndex === last ? 0 : selectedIndex + 1)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault()
          move(selectedIndex === 0 ? last : selectedIndex - 1)
        } else if (event.key === 'Home') {
          event.preventDefault()
          move(0)
        } else if (event.key === 'End') {
          event.preventDefault()
          move(last)
        }
      }}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(node) => {
            refs.current[index] = node
          }}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          className={`segmented__option ${option.value === value ? 'is-selected' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
