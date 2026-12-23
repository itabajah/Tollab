import { useMemo, useState, type ReactNode } from 'react'
import { useAppState } from '@/hooks/session'
import { formatDays, formatShortDate, WEEKDAY_NAMES } from '@/lib/dates'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Select } from '@/components/ui/Field'
import { classLabel } from '@/domain/classType'
import type { ScheduleSlot } from '@/domain/model'
import { Checkbox } from '@/components/ui/Checkbox'
import { cn } from '@/lib/cn'
import {
  applyImports,
  findTargetSemester,
  type CourseReport,
  type ImportChoices,
  type ImportQuestion,
} from '@/services/importers/applyImport'
import type { ImportedSemester } from '@/services/importers/readImport'

const STATUS_LABELS: Readonly<Record<CourseReport['status'], string>> = {
  new: 'New',
  updated: 'Changed',
  unchanged: 'No changes',
  skipped: 'Not imported',
}

const formatClassTime = (slot: Pick<ScheduleSlot, 'day' | 'start' | 'end'>) =>
  `${WEEKDAY_NAMES[slot.day]!.slice(0, 3)} ${slot.start} to ${slot.end}`

const NEW_SEMESTER = 'new'

export interface ImportDecision {
  choices: ImportChoices
  /** Set when the user sent the import to another semester than the one it names. */
  targetId?: string
}

function questionText(question: ImportQuestion): ReactNode {
  if (question.kind === 'moveExam') {
    return `Move the Moed ${question.moed} exam from ${formatShortDate(question.from)} to ${formatShortDate(question.to)}`
  }
  if (question.kind === 'moveMidterm') {
    return `Move the midterm (Moed ${question.moed}) from ${formatShortDate(question.from)} to ${formatShortDate(question.to)}`
  }
  const label = classLabel(question.slot)
  return (
    <>
      Remove {formatClassTime(question.slot)}
      {label ? (
        <>
          {' '}
          (<bdi>{label}</bdi>)
        </>
      ) : null}
      , which is not in this schedule
    </>
  )
}

function changeLines(report: CourseReport): ReactNode[] {
  const describe = (slot: CourseReport['addedClasses'][number]) => (
    <>
      <bdi>{classLabel(slot) || 'Class'}</bdi> {formatClassTime(slot)}
      {slot.room ? (
        <>
          {', '}
          <bdi>{slot.room}</bdi>
        </>
      ) : null}
    </>
  )
  return [
    ...report.addedClasses.map((slot) => <>Add {describe(slot)}</>),
    ...report.changedClasses.map(({ from, to }) => (
      <>
        Change {describe(to)} (was {formatClassTime(from)}
        {from.room ? (
          <>
            , <bdi>{from.room}</bdi>
          </>
        ) : null}
        )
      </>
    )),
    ...report.removedClasses.map((slot) => <>Remove {describe(slot)}</>),
    ...report.addedExams.map(({ moed, date }) => (
      <>
        Moed {moed} exam: {formatShortDate(date)}
      </>
    )),
    ...report.addedMidterms.map(({ moed, date, note }) => (
      <>
        Midterm (Moed {moed}): {formatShortDate(date)}
        {note ? (
          <>
            , <bdi>{note}</bdi>
          </>
        ) : null}
      </>
    )),
  ]
}

/** Shows what an import would change, and lets the user decide what is unclear. */
export function ImportPreview({
  semesters,
  onImport,
  onCancel,
}: {
  semesters: ImportedSemester[]
  onImport: (decision: ImportDecision) => void
  onCancel: () => void
}) {
  const data = useAppState((s) => s.data)
  const [choices, setChoices] = useState<Required<ImportChoices>>({
    include: {},
    numbers: {},
    answers: {},
  })
  const only = semesters.length === 1 ? semesters[0]! : null
  const [targetId, setTargetId] = useState<string | undefined>(undefined)

  const { reports } = useMemo(
    () => applyImports(data, semesters, choices, targetId),
    [data, semesters, choices, targetId],
  )

  const choose = <K extends keyof ImportChoices>(
    kind: K,
    id: string,
    value: Required<ImportChoices>[K][string],
  ) => setChoices((c) => ({ ...c, [kind]: { ...c[kind], [id]: value } }))

  const target = only ? findTargetSemester(data, only) : undefined

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()} title="Check what was found" wide>
      <div className="flex flex-col gap-5">
        {only && data.semesters.length > 0 ? (
          <Field label="Import into">
            {(id) => (
              <Select
                id={id}
                value={targetId ?? target?.id ?? NEW_SEMESTER}
                onChange={(e) =>
                  setTargetId(e.target.value === NEW_SEMESTER ? undefined : e.target.value)
                }
              >
                {target ? null : <option value={NEW_SEMESTER}>{only.name} (new)</option>}
                {data.semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        {reports.map((report, i) => (
          <section key={`${report.name}-${i}`} aria-label={report.name}>
            <h3 className="mb-1 text-lg font-semibold text-ink">
              <bdi>{report.name}</bdi>
              {report.created ? ' (new)' : ''}
            </h3>
            {report.datesChanged && semesters[i]?.dates ? (
              <p className="mb-2 text-[15px] text-ink-muted">
                Classes run {formatShortDate(semesters[i].dates.startDate) || '?'} to{' '}
                {formatShortDate(semesters[i].dates.endDate) || '?'}, with{' '}
                {formatDays(semesters[i].dates.daysOff.length)} off.
              </p>
            ) : null}
            <ul className="divide-y divide-line">
              {report.courses.map((course) => (
                <li key={course.key} className="py-3 text-ink">
                  <label className="flex cursor-pointer items-center gap-3">
                    <Checkbox
                      checked={course.status !== 'skipped'}
                      onCheckedChange={(checked) => choose('include', course.key, checked)}
                    />
                    <span
                      className={cn(
                        'min-w-0 flex-1 font-medium break-words',
                        course.status === 'skipped' && 'text-ink-muted',
                      )}
                    >
                      <bdi>{course.name}</bdi>
                    </span>
                    <span className="shrink-0 text-sm text-ink-muted">
                      {STATUS_LABELS[course.status]}
                    </span>
                  </label>

                  {course.status !== 'skipped' && course.candidates.length > 0 ? (
                    <div className="ms-8 mt-2">
                      <Field label="Several courses have this name. Which one is it?">
                        {(id) => (
                          <Select
                            id={id}
                            value={choices.numbers[course.key] ?? ''}
                            onChange={(e) => choose('numbers', course.key, e.target.value)}
                          >
                            <option value="">I don’t know (leaves out its details)</option>
                            {course.candidates.map((candidate) => (
                              <option key={candidate.number} value={candidate.number}>
                                {candidate.number}, {candidate.faculty}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    </div>
                  ) : null}

                  {changeLines(course).length > 0 ? (
                    <ul className="ms-8 mt-1 flex flex-col gap-0.5 text-sm text-ink-muted">
                      {changeLines(course).map((line, n) => (
                        <li key={n}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {course.questions.map((question) => (
                    <label
                      key={question.id}
                      className="ms-8 mt-2 flex cursor-pointer items-start gap-3 text-sm text-ink"
                    >
                      <Checkbox
                        checked={question.answer}
                        onCheckedChange={(checked) => choose('answers', question.id, checked)}
                      />
                      <span>{questionText(question)}</span>
                    </label>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <DialogActions>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onImport({ choices, ...(targetId === undefined ? {} : { targetId }) })}
          >
            Import
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
