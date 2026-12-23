import type { ReactNode } from 'react'

/** A label with its value at the other end. The whole row is the button that edits it. */
export function FactRow({
  label,
  value,
  empty,
  open,
  onOpen,
}: {
  label: ReactNode
  value: string
  /** Shown as a link when there is no value, such as "Add lecturer". */
  empty?: string
  open: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onOpen}
      className="group flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 rounded-xs py-2 text-start text-body"
    >
      <span className="shrink-0 text-ink-muted">{label}</span>
      {value ? (
        <bdi className="line-clamp-2 min-w-0 font-medium break-words text-ink group-hover:underline">
          {value}
        </bdi>
      ) : (
        <span className="font-medium text-ink underline underline-offset-[3px] group-hover:no-underline">
          {empty}
        </span>
      )}
    </button>
  )
}
