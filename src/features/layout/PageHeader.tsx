import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** The title row of a screen, with its own controls at the end. */
export function PageHeader({
  title,
  corner,
  children,
}: {
  title: string
  /** Stays beside the title; the other controls then get a line of their own. */
  corner?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h1 className="text-[min(1.875rem,13vw)] leading-tight font-bold text-ink">{title}</h1>
      {corner}
      {children ? (
        <div
          className={cn(
            'flex max-w-full min-w-0 flex-wrap items-center gap-1',
            corner !== undefined && corner !== null && 'basis-full',
          )}
        >
          {children}
        </div>
      ) : null}
    </header>
  )
}

/** Width and padding shared by the screens. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-10 lg:px-8">{children}</div>
}
