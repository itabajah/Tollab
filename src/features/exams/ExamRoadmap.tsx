import { useMemo, useState } from 'react'
import type { CustomExam, Semester } from '@/domain/model'
import {
  annotateExamStates,
  collectExams,
  roadmapStops,
  type AnnotatedExamNode,
  type ExamNode,
  type MoedFilter,
} from '@/domain/examMode'
import { semesterStudy } from '@/domain/studyPlan'
import { unwatched, upcomingExams } from '@/domain/today'
import { formatDay, formatYmd } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useUndoable } from '@/hooks/useUndoable'
import { AddRow, EmptyNote, Section, TextButton } from '@/components/ui/Section'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { CustomExamDialog } from './CustomExamDialog'
import { countdown } from './countdown'
import { RoadmapStop } from './RoadmapStop'
import { useExamActions } from './useExamActions'

const FILTERS: ReadonlyArray<{ value: MoedFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'A', label: 'Moed A' },
  { value: 'B', label: 'Moed B' },
  { value: 'midterm', label: 'Midterms' },
]

/** As many stops in a row as fit beside each other with their names readable. */
function useColumns(): number {
  const four = useMediaQuery('(min-width: 1280px)')
  const three = useMediaQuery('(min-width: 768px)')
  const two = useMediaQuery('(min-width: 560px)')
  return four ? 4 : three ? 3 : two ? 2 : 1
}

/** What is left to do before an exam. */
export interface Preparation {
  studied: number
  hours: number
  /** Recordings of the course, for its nearest exam only. */
  toWatch: number
}

function usePreparation(semester: Semester, now: Date): (exam: ExamNode) => Preparation {
  const today = formatYmd(now)
  const { plan } = useMemo(() => semesterStudy(semester, today), [semester, today])
  const upcoming = upcomingExams(semester, now)
  return (exam) => {
    const isNextOfCourse =
      upcoming.find((u) => u.exam.courseId === exam.courseId)?.exam.id === exam.id
    const course = semester.courses.find((c) => c.id === exam.courseId)
    return {
      studied: plan.sessions
        .filter((s) => s.done && s.examId === exam.id)
        .reduce((sum, s) => sum + s.hours, 0),
      hours: plan.hours[exam.id] ?? 0,
      toWatch: course && isNextOfCourse ? unwatched(course) : 0,
    }
  }
}

/** Every exam of the semester as one road, with the days to study between them. */
export function ExamRoadmap({ semester, now }: { semester: Semester; now: Date }) {
  const { hideExam, restoreExams, removeCustomExam } = useExamActions()
  const undoable = useUndoable()
  const columns = useColumns()
  const preparation = usePreparation(semester, now)
  const [chosen, setChosen] = useState<MoedFilter>('all')
  /** The exam in the dialog; null adds a new one, undefined keeps it closed. */
  const [editing, setEditing] = useState<CustomExam | null | undefined>(undefined)

  const all = collectExams(semester, { includeHidden: true })
  const filters = FILTERS.filter(
    ({ value }) =>
      value === 'all' ||
      all.some((exam) => (value === 'midterm' ? exam.kind === 'midterm' : exam.moed === value)),
  )
  const filter = filters.some(({ value }) => value === chosen) ? chosen : 'all'
  const exams = annotateExamStates(collectExams(semester, { moedFilter: filter }), now)
  const hidden = collectExams(semester, { moedFilter: filter, includeHidden: true }).filter(
    (exam) => semester.hiddenExamIds.includes(exam.id),
  )
  const stops = roadmapStops(exams, columns)
  const next = exams.find((exam) => exam.isNext)
  const passed = exams.filter((exam) => exam.state === 'passed').length

  const actions = (exam: AnnotatedExamNode) => ({
    onHide: () =>
      undoable(`${exam.name} left out of your plan`, () => hideExam(semester.id, exam.id)),
    ...(exam.kind === 'custom'
      ? {
          onEdit: () => setEditing(semester.customExams.find((e) => e.id === exam.id)),
          onDelete: () =>
            undoable(`Deleted ${exam.name}`, () => removeCustomExam(semester.id, exam.id)),
        }
      : {}),
  })

  return (
    <Section title="Exam roadmap" className="mt-5">
      {exams.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-[15px] text-ink-muted">
          <p>
            {next ? (
              <>
                Next: <bdi className="font-semibold text-ink">{next.name}</bdi>,{' '}
                {countdown(next.daysUntil).toLowerCase()}
              </>
            ) : (
              'All of them are behind you.'
            )}
          </p>
          <div className="flex items-center gap-2.5">
            <ProgressBar
              className="!w-28"
              value={passed}
              max={exams.length}
              label="Exams behind you"
            />
            <span>
              {passed} of {exams.length} done
            </span>
          </div>
        </div>
      ) : null}
      {filters.length > 2 ? (
        <div role="group" aria-label="Which exams" className="mt-3 flex flex-wrap gap-2">
          {filters.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === filter}
              onClick={() => setChosen(value)}
              className={cn(
                'min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                value === filter
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line-strong text-ink hover:bg-inset',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {all.length === 0 ? (
        <EmptyNote>
          No exam dates yet. Add them on a course page, or here for any other exam.
        </EmptyNote>
      ) : exams.length === 0 ? (
        <EmptyNote>You left all of these out of your plan. Put one back below.</EmptyNote>
      ) : (
        <ol
          className="mt-5 mb-6 grid gap-x-22"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {stops.map((stop, i) => (
            <RoadmapStop
              key={stop.date}
              stop={stop}
              lastRow={stop.row === stops.at(-1)!.row}
              // The stretch you are on now, between the last exam and the next.
              current={stop.daysUntil < 0 && (stops[i + 1]?.daysUntil ?? -1) >= 0}
              preparation={preparation}
              actions={actions}
            />
          ))}
        </ol>
      )}

      <AddRow onClick={() => setEditing(null)}>Add another exam</AddRow>
      {hidden.length > 0 ? (
        <div className="max-w-3xl border-t border-line pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-medium text-ink-muted">Not in your plan</h3>
            {hidden.length > 1 ? (
              <TextButton
                onClick={() =>
                  restoreExams(
                    semester.id,
                    hidden.map((exam) => exam.id),
                  )
                }
              >
                Put all back
              </TextButton>
            ) : null}
          </div>
          <ul>
            {hidden.map((exam) => (
              <li key={exam.id} className="flex items-center gap-3 text-[15px] text-ink-muted">
                <span className="min-w-0 flex-1">
                  <bdi>{exam.name}</bdi>
                  {exam.label ? (
                    <>
                      , <bdi>{exam.label}</bdi>
                    </>
                  ) : null}
                  , {formatDay(exam.date)}
                </span>
                <TextButton
                  aria-label={`Put ${exam.name} ${exam.label} back`}
                  onClick={() => restoreExams(semester.id, [exam.id])}
                >
                  Put back
                </TextButton>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <CustomExamDialog
        open={editing !== undefined}
        semesterId={semester.id}
        exam={editing ?? null}
        onOpenChange={(open) => {
          if (!open) setEditing(undefined)
        }}
      />
    </Section>
  )
}
