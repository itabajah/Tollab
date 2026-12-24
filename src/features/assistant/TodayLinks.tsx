import { AssistantIcon } from '@/components/ui/icons'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { routeHref } from '@/lib/route'

/** The way to the assistant on a phone, where the tabs have no room for it. */
export function AssistantButton({ className }: { className?: string }) {
  if (!useAssistant()) return null
  return (
    <a
      href={routeHref({ screen: 'assistant' })}
      aria-label={t.menu.assistant}
      className={cn('flex size-11 items-center justify-center rounded-control', className)}
    >
      <AssistantIcon size={22} />
    </a>
  )
}

/** Shown while the daily check has something the student hasn't seen. */
export function AssistantNote() {
  const unread = useAssistantState((state) => state.on && state.unread)
  if (!unread) return null
  return (
    <a
      href={routeHref({ screen: 'assistant' })}
      className="flex min-h-12 items-center gap-3 rounded-control border border-line bg-panel px-3.5 py-2.5 text-body font-medium text-ink transition-colors hover:bg-inset"
    >
      <AssistantIcon size={20} />
      {t.assistant.suggestions}
    </a>
  )
}
