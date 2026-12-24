import * as RadixDialog from '@radix-ui/react-dialog'
import { useRef, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { AssistantIcon, CloseIcon } from '@/components/ui/icons'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { Chat } from './Chat'

/**
 * The same chat on every screen, over the page it is about. On a computer the page
 * beside it stays in use; on a phone it is a sheet from the bottom.
 */
export function AskPanel() {
  const wide = useMediaQuery('(min-width: 1024px)')
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen} modal={!wide}>
      {open ? null : (
        <RadixDialog.Trigger
          aria-label={t.assistant.ask}
          title={t.assistant.ask}
          className="fixed end-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 flex size-12 items-center justify-center rounded-full border border-line-strong bg-panel text-ink shadow-md transition-colors hover:bg-inset lg:end-6 lg:bottom-6"
        >
          <AssistantIcon size={23} />
        </RadixDialog.Trigger>
      )}
      <RadixDialog.Portal>
        {wide ? null : (
          <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-[fade-in_var(--duration-base)_var(--ease-standard)]" />
        )}
        <RadixDialog.Content
          ref={panel}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            // On a phone the keyboard would cover what was said.
            const field = wide ? panel.current?.querySelector('textarea') : null
            ;(field ?? panel.current)?.focus()
          }}
          onInteractOutside={(event) => {
            if (wide) event.preventDefault()
          }}
          onClickCapture={(event) => {
            // On a phone the panel would cover the page that the link leads to.
            if (!wide && (event.target as Element).closest('a')) setOpen(false)
          }}
          className={cn(
            'fixed z-50 flex flex-col border border-line bg-surface shadow-lg focus:outline-none data-[state=open]:animate-[settle-in_var(--duration-base)_var(--ease-standard)]',
            wide
              ? 'end-6 bottom-6 h-[min(42rem,calc(100dvh-3rem))] w-[26rem] rounded-overlay'
              : 'inset-x-0 bottom-0 h-[88dvh] rounded-t-overlay pb-[env(safe-area-inset-bottom)]',
          )}
        >
          <div className="flex items-center justify-between px-4 pt-3 pb-1">
            <RadixDialog.Title className="text-xl font-bold text-ink">
              {t.menu.assistant}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton aria-label={t.common.close} variant="ghost" className="-me-2">
                <CloseIcon />
              </IconButton>
            </RadixDialog.Close>
          </div>
          <Chat inPanel />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
