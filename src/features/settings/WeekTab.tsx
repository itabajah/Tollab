import type { CalendarSettings } from '@/domain/model'
import { useAppActions } from '@/hooks/session'
import { useSemester } from '@/hooks/useSemester'
import { Field, Select } from '@/components/ui/Field'
import { cn } from '@/lib/cn'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const HOURS = Array.from({ length: 25 }, (_, hour) => hour)

const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`

/** The hours and days the Week screen shows. Every change is saved at once. */
export function WeekTab() {
  const semester = useSemester()
  const { updateCalendarSettings } = useAppActions()

  if (!semester) {
    return <p className="text-sm text-ink-muted">Add a semester first to set up its week.</p>
  }

  const { startHour, endHour, visibleDays } = semester.calendarSettings
  const save = (patch: Partial<CalendarSettings>) => updateCalendarSettings(semester.id, patch)
  const toggleDay = (day: number) =>
    save({
      visibleDays: visibleDays.includes(day)
        ? visibleDays.filter((d) => d !== day)
        : [...visibleDays, day].sort((a, b) => a - b),
    })

  // Only hours that make sense together are offered, so there is nothing to reject.
  const hourField = (
    label: string,
    value: number,
    allowed: (hour: number) => boolean,
    onPick: (hour: number) => void,
  ) => (
    <Field label={label}>
      {(id) => (
        <Select id={id} value={value} onChange={(e) => onPick(Number(e.target.value))}>
          {HOURS.filter((hour) => hour === value || allowed(hour)).map((hour) => (
            <option key={hour} value={hour}>
              {hourLabel(hour)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body text-ink-muted">
        What the Week screen shows in <bdi>{semester.name}</bdi>.
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
        {hourField(
          'Day starts at',
          startHour,
          (hour) => hour < endHour,
          (hour) => save({ startHour: hour }),
        )}
        {hourField(
          'Day ends at',
          endHour,
          (hour) => hour > startHour,
          (hour) => save({ endHour: hour }),
        )}
      </div>

      <fieldset>
        <legend className="label-caps mb-1.5 text-ink-muted">Days</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(2rem,1fr))] gap-1.5">
          {DAY_LABELS.map((label, day) => {
            const shown = visibleDays.includes(day)
            // The week needs at least one day.
            const last = shown && visibleDays.length === 1
            return (
              <label
                key={label}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-center rounded-control border text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-focus has-disabled:cursor-not-allowed',
                  shown
                    ? 'border-accent bg-accent font-medium text-on-accent'
                    : 'border-line-strong text-ink-muted hover:bg-inset',
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={shown}
                  disabled={last}
                  onChange={() => toggleDay(day)}
                />
                {label}
              </label>
            )
          })}
        </div>
      </fieldset>

      <p className="text-sm text-ink-muted">
        A week with a class outside these hours or days still shows it.
      </p>
    </div>
  )
}
