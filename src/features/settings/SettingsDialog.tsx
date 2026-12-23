import * as Tabs from '@radix-ui/react-tabs'
import { Dialog } from '@/components/ui/Dialog'
import { useLanguage } from '@/hooks/session'
import { t } from '@/lib/i18n'
import { directionOf } from '@/lib/i18n/languages'
import { ProfileTab } from './ProfileTab'
import { AppearanceTab } from './AppearanceTab'
import { WeekTab } from './WeekTab'

const tabTrigger =
  'min-h-11 rounded-xs border border-transparent px-2.5 py-1.5 sm:px-3 text-body text-ink-muted transition-colors hover:text-ink data-[state=active]:border-line data-[state=active]:bg-inset data-[state=active]:text-ink'

export type SettingsTab = 'profile' | 'appearance' | 'week'

export function SettingsDialog({
  open,
  onOpenChange,
  initialTab = 'profile',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Which tab to open on. */
  initialTab?: SettingsTab
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.common.settings} wide>
      <Tabs.Root defaultValue={initialTab} dir={directionOf(useLanguage())}>
        <Tabs.List
          className="mb-4 flex flex-wrap gap-1 border-b border-line pb-2"
          aria-label={t.settings.sections}
        >
          <Tabs.Trigger value="profile" className={tabTrigger}>
            {t.settings.tabs.profile}
          </Tabs.Trigger>
          <Tabs.Trigger value="appearance" className={tabTrigger}>
            {t.settings.tabs.appearance}
          </Tabs.Trigger>
          <Tabs.Trigger value="week" className={tabTrigger}>
            {t.settings.tabs.week}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="profile" className="min-h-[22rem] focus-visible:outline-none">
          <ProfileTab />
        </Tabs.Content>
        <Tabs.Content value="appearance" className="min-h-[22rem] focus-visible:outline-none">
          <AppearanceTab />
        </Tabs.Content>
        <Tabs.Content value="week" className="min-h-[22rem] focus-visible:outline-none">
          <WeekTab />
        </Tabs.Content>
      </Tabs.Root>
    </Dialog>
  )
}
