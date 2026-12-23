import { useState } from 'react'
import type { CustomExam, Semester } from '@/domain/model'
import { annotateExamStates, collectExams, type AnnotatedExamNode } from '@/domain/examMode'
import { formatDay, formatDays } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { courseHref } from '@/lib/route'
import { useUndoable } from '@/hooks/useUndoable'
import { AddRow, EmptyNote, Section, TextButton } from '@/components/ui/Section'
import { OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { CustomExamDialog } from '@/features/exam-mode/CustomExamDialog'
import { useExamActions } from '@/features/exam-mode/useExamActions'

const countdown = (days: number) =>
  days < 0 ? 'Passed' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`

/** All exams in order with the study time between them. Unneeded ones can be left out. */
export function ExamPlan({ semester, now }: { semester: Semester; now: Date }) {
  const { hideExam, restoreExam, removeCustomExam } = useExamActions()
  const undoable = useUndoable()
  /** The exam in the dialog; null adds a new one, undefined keeps it closed. */
  const [editing, setEditing] = useState<CustomExam | null | undefined>(undefined)

  const exams = annotateExamStates(collectExams(semester), now)
  const hidden = collectExams(semester, { includeHidden: true }).filter((exam) =>
    semester.hiddenExamIds.includes(exam.id),
  )
  const left = exams.filter((exam) => exam.daysUntil >= 0).length

  return (
    <Section title="Exams" className="mt-8 max-w-3xl" note={left > 0 ? `${left} to go` : null}>
      {exams.length === 0 && hidden.length === 0 ? (
        <EmptyNote>
          No exam dates yet. Add them on a course page, or here for any other exam.
        </EmptyNote>
      ) : null}
      <ul>
        {exams.map((exam, i) => {
          const gap = i === 0 ? 0 : exam.daysUntil - exams[i - 1]!.daysUntil
          return (
            <li key={exam.id}>
              {gap > 0 ? (
                <p className="py-1 ps-7 text-sm text-ink-muted">{formatDays(gap)} between</p>
              ) : null}
              <ExamRow
                exam={exam}
                onHide={() =>
                  undoable(`${exam.name} left out of your plan`, () =>
                    hideExam(semester.id, exam.id),
                  )
                }
                onEdit={() => setEditing(semester.customExams.find((e) => e.id === exam.id))}
                onDelete={() =>
                  undoable(`Deleted ${exam.name}`, () => removeCustomExam(semester.id, exam.id))
                }
              />
            </li>
          )
        })}
      </ul>
      <AddRow onClick={() => setEditing(null)}>Add another exam</AddRow>
      {hidden.length > 0 ? (
        <div className="border-t border-line pt-3">
          <h3 className="text-[15px] font-medium text-ink-muted">Not in your plan</h3>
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
                  onClick={() => restoreExam(semester.id, exam.id)}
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

function ExamRow({
  exam,
  onHide,
  onEdit,
  onDelete,
}: {
  exam: AnnotatedExamNode
  onHide: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const nameClass = cn(
    'font-semibold break-words hover:underline',
    exam.state === 'passed' ? 'text-ink-muted' : 'text-ink',
  )
  return (
    <div className="flex min-h-14 items-center gap-3">
      <span
        aria-hidden="true"
        {...courseColors(exam.color)}
        className="course-colors size-3.5 shrink-0 rounded-full bg-course"
      />
      <span className="min-w-0 flex-1">
        {exam.courseId && exam.moed ? (
          <a
            href={courseHref(exam.courseId, { kind: 'exam', moed: exam.moed })}
            className={nameClass}
          >
            <bdi>{exam.name}</bdi>
          </a>
        ) : (
          <button type="button" onClick={onEdit} className={cn(nameClass, 'text-start')}>
            <bdi>{exam.name}</bdi>
          </button>
        )}
        <bdi className="block text-sm text-ink-muted">{exam.label}</bdi>
      </span>
      <span className="shrink-0 text-end text-[15px]">
        <span className="block font-medium text-ink">
          {formatDay(exam.date)}
          {exam.start ? `, ${exam.start}` : ''}
        </span>
        <span className="text-sm text-ink-muted">{countdown(exam.daysUntil)}</span>
      </span>
      <OptionsMenu label={`Options for ${exam.name} ${exam.label}`.trim()}>
        <OptionItem onSelect={onHide}>Leave out of my plan</OptionItem>
        {exam.kind === 'custom' ? (
          <>
            <OptionItem onSelect={onEdit}>Edit</OptionItem>
            <OptionItem onSelect={onDelete}>Delete</OptionItem>
          </>
        ) : null}
      </OptionsMenu>
    </div>
  )
}
