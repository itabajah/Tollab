import type { ReactNode } from 'react'
import { BackIcon } from '@/components/ui/icons'

/** The way back, above the title of a screen that isn't in the menu. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="-ms-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-control pe-2 text-body text-ink"
    >
      <BackIcon />
      {children}
    </a>
  )
}
