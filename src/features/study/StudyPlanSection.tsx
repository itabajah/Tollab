import { useMemo, useState } from 'react'
import { examTitle, type ExamNode } from '@/domain/examMode'
import type { Semester, StudyPlanData } from '@/domain/model'
import { semesterStudy } from '@/domain/studyPlan'
import { formatDay, formatYmd, WEEKDAYS } from '@/lib/dates'
import { courseColors } from '@/lib/courseColor'
import { useOpenForms } from '@/hooks/useOpenForms'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input } from '@/components/ui/Field'
import { Foldable } from '@/components/ui/Foldable'
import { EmptyNote, Rows, Section, TextButton } from '@/components/ui/Section'
import { CloseIcon } from '@/components/ui/icons'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { hoursText, useStudyActions } from './useStudyActions'

/** Days that show before "Show all". */
const DAY_LIMIT = 7

/** A number of hours from 0 to `max`; null when it is anything else. */
function readHours(text: string, max: number): number | null {
  const value = text.trim() === '' ? 0 : Number(text)
  return value >= 0 && value <= max ? value : null
}

/** "4 h a day", or the range when the days differ. */
function weekText(hours: readonly number[]): string {
  const [min, max] = [Math.min(...hours), Math.max(...hours)]
  return min === max
    ? t.study.perDay(hoursText(max))
    : t.study.perDayRange(hoursText(min), hoursText(max))
}

/** Hours per exam and per weekday go in; study sessions up to each exam come out. */
export function StudyPlanSection({ semester, now }: { semester: Semester; now: Date }) {
  const today = formatYmd(now)
  const { plan, shortfalls, exams, finalsFrom } = useMemo(
    () => semesterStudy(semester, today),
    [semester, today],
  )
  const forms = useOpenForms()
  const [all, setAll] = useState(false)

  if (exams.length === 0) return null

  const byId = new Map(exams.map((exam) => [exam.id, exam]))
  const ahead = plan.sessions.filter((s) => !s.done && byId.has(s.examId))
  const days = [...new Set(ahead.map((s) => s.date))]
  const total = ahead.reduce((sum, s) => sum + s.hours, 0)
  const studied = (examId: string) =>
    plan.sessions.filter((s) => s.done && s.examId === examId).reduce((sum, s) => sum + s.hours, 0)

  return (
    <Section
      title={t.study.plan}
      className="mt-8 max-w-3xl"
      note={total > 0 ? t.study.toGo(hoursText(total)) : null}
    >
      <p className="py-1 text-body text-ink-muted">{t.study.intro}</p>
      <Rows>
        {exams.map((exam) => (
          <ExamHours
            key={`${exam.id} ${plan.hours[exam.id] ?? 0}`}
            semesterId={semester.id}
            exam={exam}
            hours={plan.hours[exam.id] ?? 0}
            studied={studied(exam.id)}
          />
        ))}
        <li>
          <FactRow
            label={t.study.time}
            value={weekText(plan.hoursByWeekday)}
            open={forms.isOpen('time')}
            onOpen={() => forms.toggle('time')}
          />
          {forms.has('time') ? (
            <Foldable open={forms.isOpen('time')}>
              <TimeForm
                semesterId={semester.id}
                plan={plan}
                finalsFrom={finalsFrom}
                onClose={() => forms.close('time')}
              />
            </Foldable>
          ) : null}
        </li>
      </Rows>
      {shortfalls.length > 0 ? (
        <div
          role="status"
          className="mt-3 rounded-card bg-warning-bg p-3 text-sm text-warning-text"
        >
          <ul>
            {shortfalls.map(({ examId, hours }) => {
              const exam = byId.get(examId)!
              return (
                <li key={examId}>
                  {fill(t.study.shortfall(hoursText(hours), hours), {
                    exam: (
                      <>
                        <bdi>{exam.name}</bdi>
                        {exam.label ? (
                          <>
                            {t.common.comma}
                            <bdi>{exam.label}</bdi>
                          </>
                        ) : null}
                      </>
                    ),
                  })}
                </li>
              )
            })}
          </ul>
          <p>{t.study.shortfallHelp}</p>
        </div>
      ) : null}
      {days.length > 0 ? (
        <ol className="mt-4 flex flex-col gap-2">
          {(all ? days : days.slice(0, DAY_LIMIT)).map((date) => (
            <li key={date} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 text-body">
              <span className="text-ink-muted">
                {date === today ? t.common.today : formatDay(date)}
              </span>
              <ul className="flex flex-col gap-1">
                {ahead
                  .filter((s) => s.date === date)
                  .map((s) => {
                    const exam = byId.get(s.examId)!
                    return (
                      <li key={s.id} className="flex items-baseline gap-2.5 text-ink">
                        <span
                          aria-hidden="true"
                          {...courseColors(exam.color)}
                          className="course-colors size-2.5 shrink-0 rounded-full bg-course"
                        />
                        <span className="min-w-0 flex-1 break-words">
                          <bdi>{exam.name}</bdi>
                        </span>
                        <span className="shrink-0 font-medium">{hoursText(s.hours)}</span>
                      </li>
                    )
                  })}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyNote>{t.study.none}</EmptyNote>
      )}
      {days.length > DAY_LIMIT ? (
        <TextButton onClick={() => setAll((shown) => !shown)}>
          {all ? t.study.showLess : t.study.showAll(days.length)}
        </TextButton>
      ) : null}
    </Section>
  )
}

function ExamHours({
  semesterId,
  exam,
  hours,
  studied,
}: {
  semesterId: string
  exam: ExamNode
  hours: number
  studied: number
}) {
  const { edit } = useStudyActions()
  const [value, setValue] = useState(hours > 0 ? String(hours) : '')
  const parsed = readHours(value, 1000)

  const save = () => {
    if (parsed === null) return setValue(hours > 0 ? String(hours) : '')
    if (parsed === hours) return
    edit(semesterId, (plan) => ({ ...plan, hours: { ...plan.hours, [exam.id]: parsed } }))
  }

  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5">
      <span
        aria-hidden="true"
        {...courseColors(exam.color)}
        className="course-colors size-3.5 shrink-0 rounded-full bg-course"
      />
      <span className="min-w-0 flex-1">
        <bdi className="font-medium break-words text-ink">{exam.name}</bdi>
        <span className="block text-sm text-ink-muted">
          {exam.label ? (
            <>
              <bdi>{exam.label}</bdi>
              {t.common.comma}
            </>
          ) : null}
          {formatDay(exam.date)}
          {studied > 0 ? t.common.comma + t.study.studied(hoursText(studied)) : ''}
        </span>
      </span>
      <label className="flex shrink-0 items-center gap-2 text-body text-ink-muted">
        <Input
          aria-label={t.study.hoursFor(examTitle(exam))}
          inputMode="decimal"
          className="!w-18 text-end"
          placeholder="0"
          value={value}
          aria-invalid={parsed === null ? true : undefined}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
          }}
        />
        {t.study.hoursUnit}
      </label>
    </li>
  )
}

function TimeForm({
  semesterId,
  plan,
  finalsFrom,
  onClose,
}: {
  semesterId: string
  plan: StudyPlanData
  finalsFrom: string
  onClose: () => void
}) {
  const { edit } = useStudyActions()
  const [hours, setHours] = useState(plan.hoursByWeekday.map(String))
  const [from, setFrom] = useState(finalsFrom)
  const [daysOff, setDaysOff] = useState(plan.daysOff)
  const [newDayOff, setNewDayOff] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    const parsed = hours.map((text) => readHours(text, 24))
    if (parsed.includes(null)) return setError(t.study.enterHours)
    edit(semesterId, (current) => ({
      ...current,
      hoursByWeekday: parsed.map((value) => value ?? 0),
      // Left alone, it keeps following the last day of classes.
      finalsFrom: from === finalsFrom ? current.finalsFrom : from,
      // A date that was picked but not added is meant to be saved too.
      daysOff: newDayOff ? [...daysOff, newDayOff] : daysOff,
    }))
    onClose()
  }

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <fieldset>
        <legend className="label-caps mb-1.5 text-ink-muted">{t.study.hoursPerDay}</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEKDAYS.map((day) => (
            <label key={day} className="flex flex-col gap-1 text-sm text-ink-muted">
              {t.dates.weekdayShort(day)}
              <Input
                aria-label={t.study.hoursOn(t.dates.weekday(day))}
                inputMode="decimal"
                value={hours[day]}
                onChange={(e) =>
                  setHours(hours.map((text, i) => (i === day ? e.target.value : text)))
                }
              />
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t.study.startFinals} hint={t.study.startFinalsHint}>
        {(id) => <DateInput id={id} value={from} onChange={setFrom} />}
      </Field>
      <Field label={t.study.daysOff}>
        {(id) => (
          <div className="flex gap-2">
            <DateInput id={id} value={newDayOff} onChange={setNewDayOff} />
            <Button
              disabled={!newDayOff}
              onClick={() => {
                setDaysOff([...new Set([...daysOff, newDayOff])].sort())
                setNewDayOff('')
              }}
            >
              {t.common.addDay}
            </Button>
          </div>
        )}
      </Field>
      {daysOff.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {daysOff.map((day) => (
            <li
              key={day}
              className="flex items-center gap-1 rounded-control bg-surface ps-3 text-sm text-ink"
            >
              {formatDay(day)}
              <button
                type="button"
                aria-label={t.common.remove(formatDay(day))}
                className="flex size-9 items-center justify-center rounded-control text-ink-muted hover:text-ink"
                onClick={() => setDaysOff(daysOff.filter((d) => d !== day))}
              >
                <CloseIcon width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary">
          {t.common.save}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
      </div>
    </form>
  )
}
