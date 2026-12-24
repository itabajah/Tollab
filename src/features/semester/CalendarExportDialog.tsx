import { useState } from 'react'
import type { Semester } from '@/domain/model'
import { semesterLabel } from '@/domain/semester'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { buildCalendarIcs } from '@/services/exporters/calendarIcs'
import { semesterCalendar, type CalendarChoices } from '@/services/exporters/semesterCalendar'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { downloadText } from '@/features/settings/download'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { TextButton } from '@/components/ui/Section'
import { useToast } from '@/components/ui/Toast'

const CHOICES: ReadonlyArray<keyof CalendarChoices> = ['classes', 'exams', 'midterms', 'homework']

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
    const name = semesterLabel(semester.name)
    const text = buildCalendarIcs({ name, weekly, dated }, new Date())
    downloadText(`tollab-${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.ics`, text, 'text/calendar')
    toast.success(t.semester.exportSaved)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.semester.export}>
      <fieldset>
        <legend className="text-body text-ink-muted">{t.semester.exportWhat}</legend>
        {CHOICES.map((key) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-ink">
            <Checkbox
              checked={choices[key]}
              onCheckedChange={(checked) => setChoices((c) => ({ ...c, [key]: checked }))}
            />
            {t.semester.exportChoices[key]}
          </label>
        ))}
      </fieldset>
      {missingDates ? (
        <p role="status" className="mt-2 rounded-card bg-warning-bg p-3 text-sm text-warning-text">
          {fill(t.semester.exportNoDates, {
            add: (
              <TextButton
                className="min-h-0 text-warning-text"
                onClick={() => {
                  onOpenChange(false)
                  openEditSemester()
                }}
              >
                {t.semester.addDates}
              </TextButton>
            ),
          })}
        </p>
      ) : null}
      <div className="mt-3 flex flex-col gap-2 text-sm text-ink-muted">
        <p>{t.semester.exportPhone}</p>
        <p>{t.semester.exportGoogle}</p>
        <p>{t.semester.exportLater}</p>
      </div>
      <DialogActions>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {t.common.cancel}
        </Button>
        <Button variant="primary" disabled={count === 0} onClick={save}>
          {t.semester.exportSave}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
