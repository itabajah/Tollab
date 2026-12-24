import { useState, type ReactNode } from 'react'
import { gradeSummary, neededForTarget, type TargetResult } from '@/domain/grades'
import type { GradeGoal } from '@/domain/model'
import { sortSemesters } from '@/domain/semester'
import { useAppActions, useAppState } from '@/hooks/session'
import { useOpenForms } from '@/hooks/useOpenForms'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input } from '@/components/ui/Field'
import { Rows, Section } from '@/components/ui/Section'
import { t } from '@/lib/i18n'
import { readNumber } from '@/lib/readNumber'

const round = (value: number, digits: number) => Number(value.toFixed(digits))
const pointsText = (points: number) => t.grades.points(round(points, 2))

function targetText(result: TargetResult, target: number): string {
  switch (result.status) {
    case 'possible':
      return t.grades.possible(target, result.needed, pointsText(result.openPoints))
    case 'reached':
      return t.grades.reached(target)
    case 'impossible':
      return t.grades.impossible(target)
    case 'empty':
      return t.grades.empty
  }
}

/** The average over all semesters, and the grade still needed for the target. */
export function GradesSection({ onlyWhenUsed = false }: { onlyWhenUsed?: boolean }) {
  const semesters = useAppState((s) => s.data.semesters)
  const goal = useAppState((s) => s.data.gradeGoal)
  const forms = useOpenForms()

  // Oldest first: the last grade of a repeated course is the one that counts.
  const courses = [...sortSemesters(semesters)].reverse().flatMap((s) => s.courses)
  const prior = { points: goal.priorPoints, average: goal.priorAverage }
  const { average, countedPoints } = gradeSummary(courses, prior)
  if (onlyWhenUsed && average === null && goal.target === null) return null

  const withoutPoints = courses.filter(
    (c) => c.gradeType === 'numeric' && !(Number(c.points) > 0),
  ).length

  return (
    <Section title={t.grades.title}>
      <Rows>
        <li className="flex min-h-12 items-center justify-between gap-4 py-2 text-body">
          <span className="text-ink-muted">{t.grades.average}</span>
          <span className="text-end font-medium text-ink">
            {average === null
              ? t.grades.noGrades
              : t.grades.averageFrom(String(round(average, 1)), pointsText(countedPoints))}
          </span>
        </li>
        <li>
          {forms.has('target') ? (
            <TargetForm goal={goal} onClose={() => forms.close('target')} />
          ) : (
            <FactRow
              label={t.grades.target}
              value={goal.target === null ? '' : String(goal.target)}
              empty={t.grades.setTarget}
              open={false}
              onOpen={() => forms.open('target')}
            />
          )}
        </li>
        <li>
          {forms.has('prior') ? (
            <PriorForm goal={goal} onClose={() => forms.close('prior')} />
          ) : (
            <FactRow
              label={t.grades.earlier}
              value={
                goal.priorPoints > 0
                  ? t.grades.averageFrom(String(goal.priorAverage), pointsText(goal.priorPoints))
                  : ''
              }
              empty={t.grades.addAverage}
              open={false}
              onOpen={() => forms.open('prior')}
            />
          )}
        </li>
      </Rows>
      {goal.target === null ? null : (
        <p className="mt-1 text-body font-medium text-ink">
          {targetText(neededForTarget(courses, goal.target, prior), goal.target)}
        </p>
      )}
      {withoutPoints > 0 ? (
        <p className="mt-1 text-sm text-ink-muted">{t.grades.withoutPoints(withoutPoints)}</p>
      ) : null}
    </Section>
  )
}

function GoalForm({
  onSave,
  onClose,
  children,
}: {
  onSave: () => void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <form
      className="flex flex-col gap-3 py-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      {children}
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

function TargetForm({ goal, onClose }: { goal: GradeGoal; onClose: () => void }) {
  const { updateGradeGoal } = useAppActions()
  const [value, setValue] = useState(goal.target === null ? '' : String(goal.target))
  const [error, setError] = useState<string | null>(null)

  return (
    <GoalForm
      onClose={onClose}
      onSave={() => {
        const target = readNumber(value, 100)
        if (value.trim() && target === null) return setError(t.grades.enterTarget)
        updateGradeGoal({ target })
        onClose()
      }}
    >
      <Field label={t.grades.target} hint={t.grades.targetHint} error={error}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            autoFocus
            value={value}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
    </GoalForm>
  )
}

function PriorForm({ goal, onClose }: { goal: GradeGoal; onClose: () => void }) {
  const { updateGradeGoal } = useAppActions()
  const has = goal.priorPoints > 0
  const [average, setAverage] = useState(has ? String(goal.priorAverage) : '')
  const [points, setPoints] = useState(has ? String(goal.priorPoints) : '')
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    if (!average.trim() && !points.trim()) {
      updateGradeGoal({ priorAverage: 0, priorPoints: 0 })
      return onClose()
    }
    const priorAverage = readNumber(average, 100)
    const priorPoints = readNumber(points, 1000)
    if (priorAverage === null) return setError(t.grades.enterAverage)
    if (!priorPoints) return setError(t.grades.enterPoints)
    updateGradeGoal({ priorAverage, priorPoints })
    onClose()
  }

  return (
    <GoalForm onClose={onClose} onSave={save}>
      <p className="text-sm text-ink-muted">{t.grades.earlierHelp}</p>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t.grades.average}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              autoFocus
              value={average}
              onChange={(e) => setAverage(e.target.value)}
            />
          )}
        </Field>
        <Field label={t.grades.pointsLabel}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          )}
        </Field>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
    </GoalForm>
  )
}
