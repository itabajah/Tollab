import * as RadixDialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { IconButton } from './IconButton'
import { CloseIcon } from './icons'

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** Visually hidden description for screen readers; optional. */
  description?: string
  wide?: boolean
  /** Optional sticky footer (outside the scroll area) for primary actions. */
  footer?: ReactNode
  children: ReactNode
}

/** Modal dialog: dim + blurred overlay, token elevation, sticky title, in/out animation. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  wide,
  footer,
  children,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=closed]:animate-[fade-out_var(--duration-fast)_var(--ease-standard)] data-[state=open]:animate-[fade-in_var(--duration-base)_var(--ease-standard)]" />
        <RadixDialog.Content
          className={cn(
            // Center via the `transform` property (NOT Tailwind's -translate-*,
            // which emit the separate CSS `translate` property). The dialog-in/out
            // keyframes animate `transform`, so they must own the -50%/-50%
            // centering too — otherwise the two compose and the dialog animates
            // in off-center, then snaps to center when the animation ends.
            // A second click of a double click must not reach a window that is closing.
            'data-[state=closed]:pointer-events-none! fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[95vw] [transform:translate(-50%,-50%)] flex-col overflow-hidden rounded-overlay border border-line bg-panel shadow-lg focus:outline-none data-[state=closed]:animate-[dialog-out_var(--duration-fast)_var(--ease-standard)] data-[state=open]:animate-[dialog-in_var(--duration-base)_var(--ease-emphasized)]',
            wide ? 'max-w-[700px]' : 'max-w-[480px]',
          )}
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <RadixDialog.Title className="text-xl font-bold text-ink">{title}</RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton aria-label={t.common.close} variant="ghost" className="-me-2">
                <CloseIcon />
              </IconButton>
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="sr-only">{description}</RadixDialog.Description>
          ) : null}
          <div className="overflow-y-auto px-5 pt-2 pb-5">{children}</div>
          {footer ? (
            <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">
              {footer}
            </div>
          ) : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-2 flex flex-wrap items-center justify-end gap-2">{children}</div>
}
