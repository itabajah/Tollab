import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Chips to choose from, under a title. */
export function Choices({
  label,
  error,
  children,
}: {
  label: string
  error?: string | null
  children: ReactNode
}) {
  return (
    // A fieldset is as wide as its longest chip unless told otherwise.
    <fieldset className="min-w-0">
      <legend className="label-caps mb-2 text-ink-muted">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-error-text">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

const chipClass =
  'flex min-h-11 max-w-full items-center gap-2 rounded-full border px-4 text-body font-medium transition-colors'

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        chipClass,
        selected
          ? 'border-accent bg-accent text-on-accent'
          : 'border-line-strong text-ink hover:bg-inset',
      )}
    >
      {children}
    </button>
  )
}

/** A chip that holds a field, such as a date. */
export function ChipField({
  label,
  disabled = false,
  children,
}: {
  label: string
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        chipClass,
        'border-line-strong text-ink focus-within:ring-2 focus-within:ring-focus',
        disabled && 'opacity-50',
      )}
    >
      {label}
      {children}
    </label>
  )
}
