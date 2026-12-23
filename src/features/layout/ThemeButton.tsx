import { useAppActions } from '@/hooks/session'
import { useShownTheme } from '@/hooks/useShownTheme'
import { MoonIcon, SunIcon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'

/** Switches to the other theme and keeps it. Following the device again is in Settings. */
export function ThemeButton({ className }: { className?: string }) {
  const { updateSettings } = useAppActions()
  const other = useShownTheme() === 'dark' ? 'light' : 'dark'
  const Icon = other === 'dark' ? MoonIcon : SunIcon
  const label = other === 'dark' ? t.menu.dark : t.menu.light
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => updateSettings({ theme: other, themeFromDevice: false })}
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-control transition-colors',
        className,
      )}
    >
      <Icon width={21} height={21} />
    </button>
  )
}
