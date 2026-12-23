import * as Menu from '@radix-ui/react-dropdown-menu'
import type { ReactNode } from 'react'
import { useLanguage } from '@/hooks/session'
import { cn } from '@/lib/cn'
import { directionOf } from '@/lib/i18n/languages'
import { CheckIcon, MoreIcon } from './icons'

const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-control pe-3 ps-9 text-body text-ink outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-inset'

/** The "..." button for the less used choices of a list. */
export function OptionsMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Root dir={directionOf(useLanguage())}>
      <Menu.Trigger
        aria-label={label}
        className="-me-2.5 flex size-11 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-inset hover:text-ink"
      >
        <MoreIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          collisionPadding={12}
          className="z-50 max-h-[70vh] min-w-56 overflow-y-auto rounded-card border border-line bg-panel p-1.5 shadow-md"
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function OptionItem({
  onSelect,
  disabled = false,
  children,
}: {
  onSelect: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <Menu.Item onSelect={onSelect} disabled={disabled} className={itemClass}>
      {children}
    </Menu.Item>
  )
}

/** One choice out of several, such as a sort order. */
export function OptionGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <>
      <Menu.Label className="px-3 pt-2 pb-1 text-sm text-ink-muted">{label}</Menu.Label>
      <Menu.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
        {options.map((option) => (
          <Menu.RadioItem
            key={option.value}
            value={option.value}
            className={cn(itemClass, 'relative')}
          >
            <Menu.ItemIndicator className="absolute start-3">
              <CheckIcon width={16} height={16} />
            </Menu.ItemIndicator>
            {option.label}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
      <Menu.Separator className="mx-1 my-1.5 h-px bg-line last:hidden" />
    </>
  )
}
