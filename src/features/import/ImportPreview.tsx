import { useMemo, useState, type ReactNode } from 'react'
import { semesterLabel } from '@/domain/semester'
import { useAppState } from '@/hooks/session'
import { formatShortDate } from '@/lib/dates'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogActions } from '@/components/ui/Dialog'
import { Field, Select } from '@/components/ui/Field'
import { classLabel } from '@/domain/classType'
import type { ScheduleSlot } from '@/domain/model'
import { Checkbox } from '@/components/ui/Checkbox'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import {
  applyImports,
  findTargetSemester,
  type CourseReport,
  type ImportChoices,
  type ImportQuestion,
} from '@/services/importers/applyImport'
import type { ImportedSemester } from '@/services/importers/readImport'

const formatClassTime = (slot: Pick<ScheduleSlot, 'day' | 'start' | 'end'>) =>
  t.dates.weekdayTime(slot.day, t.dates.range(slot.start, slot.end))

const NEW_SEMESTER = 'new'

export interface ImportDecision {
  choices: ImportChoices
  /** Set when the user sent the import to another semester than the one it names. */
  targetId?: string
}

function questionText(question: ImportQuestion): ReactNode {
  if (question.kind === 'moveExam') {
    return t.import.moveExam(
      question.moed,
      formatShortDate(question.from),
      formatShortDate(question.to),
    )
  }
  if (question.kind === 'removeExam') {
    return t.import.removeExam(question.moed, formatShortDate(question.date))
  }
  if (question.kind === 'moveMidterm') {
    return t.import.moveMidterm(
      question.moed,
      formatShortDate(question.from),
      formatShortDate(question.to),
    )
  }
  const label = classLabel(question.slot)
  const time = formatClassTime(question.slot)
  if (!label) return t.import.removeClass(time)
  return fill(t.import.removeNamedClass(time), { label: <bdi>{label}</bdi> })
}

/** Joins what is known, leaving out what is empty. */
const withDetail = (text: ReactNode, detail: string) => (
  <>
    {text}
    {detail ? (
      <>
        {t.common.comma}
        <bdi>{detail}</bdi>
      </>
    ) : null}
  </>
)

function changeLines(report: CourseReport): ReactNode[] {
  const describe = (slot: CourseReport['addedClasses'][number]) =>
    withDetail(
      <>
        <bdi>{classLabel(slot) || t.import.class}</bdi> {formatClassTime(slot)}
      </>,
      slot.room,
    )
  return [
    ...report.addedClasses.map((slot) => fill(t.import.add, { class: describe(slot) })),
    ...report.changedClasses.map(({ from, to }) =>
      fill(t.import.change, {
        class: describe(to),
        before: withDetail(formatClassTime(from), from.room),
      }),
    ),
    ...report.removedClasses.map((slot) => fill(t.import.remove, { class: describe(slot) })),
    ...report.addedExams.map(({ moed, date }) => t.import.exam(moed, formatShortDate(date))),
    ...report.addedMidterms.map(({ moed, date, note }) =>
      withDetail(t.import.midterm(moed, formatShortDate(date)), note),
    ),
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
    <Dialog open onOpenChange={(open) => !open && onCancel()} title={t.import.check} wide>
      <div className="flex flex-col gap-5">
        {only && data.semesters.length > 0 ? (
          <Field label={t.import.into}>
            {(id) => (
              <Select
                id={id}
                value={targetId ?? target?.id ?? NEW_SEMESTER}
                onChange={(e) =>
                  setTargetId(e.target.value === NEW_SEMESTER ? undefined : e.target.value)
                }
              >
                {target ? null : (
                  <option value={NEW_SEMESTER}>
                    {t.import.newSemester(semesterLabel(only.name))}
                  </option>
                )}
                {data.semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semesterLabel(semester.name)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        {reports.map((report, i) => (
          <section key={`${report.name}-${i}`} aria-label={semesterLabel(report.name)}>
            <h3 className="mb-1 text-lg font-semibold text-ink">
              {fill(report.created ? t.import.newMark : '{name}', {
                name: <bdi>{semesterLabel(report.name)}</bdi>,
              })}
            </h3>
            {report.datesChanged ? (
              <p className="mb-2 text-body text-ink-muted">
                {t.import.classesRun(
                  formatShortDate(report.dates.startDate) || '?',
                  formatShortDate(report.dates.endDate) || '?',
                  report.dates.daysOff.length,
                )}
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
                      {t.import.status[course.status]}
                    </span>
                  </label>

                  {course.status !== 'skipped' && course.candidates.length > 0 ? (
                    <div className="ms-8 mt-2">
                      <Field label={t.import.whichOne}>
                        {(id) => (
                          <Select
                            id={id}
                            value={choices.numbers[course.key] ?? ''}
                            onChange={(e) => choose('numbers', course.key, e.target.value)}
                          >
                            <option value="">{t.import.dontKnow}</option>
                            {course.candidates.map((candidate) => (
                              <option key={candidate.number} value={candidate.number}>
                                {[candidate.number, candidate.faculty]
                                  .filter(Boolean)
                                  .join(t.common.comma)}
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
            {t.common.cancel}
          </Button>
          <Button
            variant="primary"
            onClick={() => onImport({ choices, ...(targetId === undefined ? {} : { targetId }) })}
          >
            {t.common.import}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  )
}
