import { useState } from 'react'
import type { Semester } from '@/domain/model'
import { buildCalendarIcs } from '@/services/exporters/calendarIcs'
import { semesterCalendar, type CalendarChoices } from '@/services/exporters/semesterCalendar'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { downloadText } from '@/features/settings/download'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { TextButton } from '@/components/ui/Section'
import { useToast } from '@/components/ui/Toast'

const CHOICES: ReadonlyArray<{ key: keyof CalendarChoices; label: string }> = [
  { key: 'classes', label: 'Classes, every week' },
  { key: 'exams', label: 'Exams' },
  { key: 'midterms', label: 'Midterms' },
  { key: 'homework', label: 'Open homework' },
]

/** Saves the semester as a file that calendar apps can open. */
export function CalendarExportDialog({
  semester,
  open,
  onOpenChange,
}: {
  semester: Semester
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { openEditSemester } = useAppDialogs()
  const toast = useToast()
  const [choices, setChoices] = useState<CalendarChoices>({
    classes: true,
    exams: true,
    midterms: true,
    homework: true,
  })
  const { weekly, dated, missingDates } = semesterCalendar(semester, choices)
  const count = weekly.length + dated.length

  const save = () => {
    const text = buildCalendarIcs({ name: semester.name, weekly, dated }, new Date())
    downloadText(
      `tollab-${semester.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.ics`,
      text,
      'text/calendar',
    )
    toast.success('Calendar file saved')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Export to calendar">
      <fieldset>
        <legend className="text-[15px] text-ink-muted">What to put in the calendar</legend>
        {CHOICES.map(({ key, label }) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-ink">
            <Checkbox
              checked={choices[key]}
              onCheckedChange={(checked) => setChoices((c) => ({ ...c, [key]: checked }))}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {missingDates ? (
        <p role="status" className="mt-2 rounded-card bg-warning-bg p-3 text-sm text-warning-text">
          Classes are left out until Tollab knows when they start and end.{' '}
          <TextButton
            className="min-h-0 text-warning-text"
            onClick={() => {
              onOpenChange(false)
              openEditSemester()
            }}
          >
            Add the dates
          </TextButton>
        </p>
      ) : null}
      <div className="mt-3 flex flex-col gap-2 text-sm text-ink-muted">
        <p>Open the saved file with the calendar app on your phone to add everything in it.</p>
        <p>
          For Google Calendar, use a computer: on calendar.google.com open Settings, then Import
          &amp; export. The events then show on your phone too.
        </p>
        <p>
          Later changes in Tollab don’t reach your calendar by themselves. If you pick a separate
          calendar for the file, you can empty it and import a new one.
        </p>
      </div>
      <DialogActions>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="primary" disabled={count === 0} onClick={save}>
          Save calendar file
        </Button>
      </DialogActions>
    </Dialog>
  )
}
