import * as Menu from '@radix-ui/react-dropdown-menu'
import { semesterLabel, sortSemesters } from '@/domain/semester'
import { useAppActions, useAppState, useLanguage } from '@/hooks/session'
import { useSemester } from '@/hooks/useSemester'
import { navigate, useRoute } from '@/hooks/useRoute'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { CalendarIcon, CheckIcon, ChevronDownIcon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { directionOf } from '@/lib/i18n/languages'

const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-3 text-body text-ink outline-none data-[highlighted]:bg-inset'

/** Shows the selected semester; opens the others, adding and editing. */
export function SemesterMenu({
  className,
  small = false,
}: {
  className?: string
  /** Only an icon, for the shrunk side menu. */
  small?: boolean
}) {
  const semesters = useAppState((s) => s.data.semesters)
  const current = useSemester()
  const { selectSemester } = useAppActions()
  const { openAddSemester, openEditSemester } = useAppDialogs()
  const route = useRoute()
  const dir = directionOf(useLanguage())

  if (!current) return null

  const select = (id: string) => {
    selectSemester(id)
    // The open course belongs to the semester being left.
    if (route.screen === 'course') navigate({ screen: 'courses' })
  }

  return (
    <Menu.Root dir={dir}>
      <Menu.Trigger
        {...(small ? { 'data-tip': semesterLabel(current.name) } : {})}
        className={cn(
          'flex min-h-11 max-w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-control px-3 text-body text-ink transition-colors hover:bg-inset',
          className,
        )}
      >
        <span className="sr-only">{t.semesters.menuLabel}</span>
        {small ? <CalendarIcon size={20} /> : null}
        <bdi className={small ? 'sr-only' : 'truncate'}>{semesterLabel(current.name)}</bdi>
        {small ? null : <ChevronDownIcon className="shrink-0" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side={!small ? 'bottom' : dir === 'rtl' ? 'left' : 'right'}
          align="end"
          sideOffset={small ? 16 : 4}
          collisionPadding={12}
          className="z-50 max-h-[70vh] min-w-60 overflow-y-auto rounded-card border border-line bg-panel p-1.5 shadow-md"
        >
          <Menu.RadioGroup value={current.id} onValueChange={select}>
            {sortSemesters(semesters).map((semester) => (
              <Menu.RadioItem key={semester.id} value={semester.id} className={itemClass}>
                <span className="w-4">
                  <Menu.ItemIndicator>
                    <CheckIcon width={16} height={16} />
                  </Menu.ItemIndicator>
                </span>
                <bdi>{semesterLabel(semester.name)}</bdi>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Separator className="mx-1 my-1.5 h-px bg-line" />
          <Menu.Item className={cn(itemClass, 'ps-9')} onSelect={openEditSemester}>
            {t.semesters.editNameDates}
          </Menu.Item>
          <Menu.Item className={cn(itemClass, 'ps-9')} onSelect={openAddSemester}>
            {t.semesters.addASemester}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
