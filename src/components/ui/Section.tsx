import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useAutoAnimate } from '@formkit/auto-animate/react'
import { cn } from '@/lib/cn'
import { PlusIcon } from './icons'

/** A titled part of a screen: heading, an optional note and control, then the content. */
export function Section({
  title,
  note,
  action,
  className,
  children,
}: {
  title: string
  note?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('panel', className)}>
      <div className="mb-1 flex min-h-9 flex-wrap items-center gap-x-3">
        <h2 id={id} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        {note ? <span className="ms-auto text-sm text-ink-muted">{note}</span> : null}
        {action ? <div className={cn('flex', !note && 'ms-auto')}>{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

/** Rows separated by hairlines. They slide and fade when one is added, ticked off or moved. */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  // Does nothing for people who ask their device for less motion.
  const [list] = useAutoAnimate<HTMLUListElement>({ duration: 220 })
  return (
    <ul ref={list} className={cn('relative divide-y divide-line', className)}>
      {children}
    </ul>
  )
}

/** The "add one more" line that closes a list. */
export function AddRow({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="flex min-h-12 w-full items-center gap-2.5 border-t border-line text-start font-medium text-ink hover:underline"
    >
      <PlusIcon width={20} height={20} strokeWidth={2.2} />
      {children}
    </button>
  )
}

/** A quiet button that reads as a link. */
export function TextButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'min-h-11 text-start text-sm font-medium text-ink underline underline-offset-[3px] hover:no-underline',
        className,
      )}
    />
  )
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-3 text-body text-ink-muted">{children}</p>
}
