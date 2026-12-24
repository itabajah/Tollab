import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface Choice<T extends string> {
  value: T
  label: string
  /** What picking it looks like. */
  preview?: ReactNode
}

/** One question with a few answers side by side, each showing what it does. */
export function ChoiceCards<T extends string>({
  legend,
  columns = 'grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))]',
  choices,
  value,
  onChange,
}: {
  legend: string
  /** For more answers than fit in one row on a phone. */
  columns?: string
  choices: ReadonlyArray<Choice<T>>
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className="label-caps mb-1.5 text-ink-muted">{legend}</legend>
      <div className={cn('grid gap-2', columns)}>
        {choices.map((choice) => (
          <label
            key={choice.value}
            className={cn(
              'flex min-h-11 cursor-pointer flex-col items-center justify-center gap-2 rounded-control border px-2 py-2.5 text-center text-body leading-tight text-ink transition-colors has-focus-visible:ring-2 has-focus-visible:ring-focus',
              choice.value === value
                ? 'border-accent bg-inset font-medium ring-1 ring-accent'
                : 'border-line-strong hover:bg-inset',
            )}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={choice.value === value}
              onChange={() => onChange(choice.value)}
            />
            {choice.preview}
            {choice.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
