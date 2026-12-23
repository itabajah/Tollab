import { useState, type ReactNode } from 'react'
import { gradeSummary, neededForTarget, type TargetResult } from '@/domain/grades'
import type { GradeGoal } from '@/domain/model'
import { sortSemesters } from '@/domain/semester'
import { useAppActions, useAppState } from '@/hooks/session'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input } from '@/components/ui/Field'
import { Rows, Section } from '@/components/ui/Section'

const round = (value: number, digits = 1) => String(Number(value.toFixed(digits)))
const pointsText = (points: number) => (points === 1 ? '1 point' : `${round(points, 2)} points`)

/** A number from `min` to `max`; null when it is anything else. */
function readNumber(text: string, max: number): number | null {
  const value = text.trim() === '' ? NaN : Number(text)
  return value >= 0 && value <= max ? value : null
}

function targetText(result: TargetResult, target: number): string {
  switch (result.status) {
    case 'possible':
      return `To reach ${target} you need ${result.needed} on average in the courses without a grade (${pointsText(result.openPoints)}).`
    case 'reached':
      return `You reach ${target} whatever the open grades turn out to be.`
    case 'impossible':
      return `${target} is out of reach with the courses in Tollab, even with 100 in every open one.`
    case 'empty':
      return 'Add courses with points to see what you need.'
  }
}

/** The average over all semesters, and the grade still needed for the target. */
export function GradesSection({ onlyWhenUsed = false }: { onlyWhenUsed?: boolean }) {
  const semesters = useAppState((s) => s.data.semesters)
  const goal = useAppState((s) => s.data.gradeGoal)
  const [editing, setEditing] = useState<'target' | 'prior' | null>(null)

  // Oldest first: the last grade of a repeated course is the one that counts.
  const courses = [...sortSemesters(semesters)].reverse().flatMap((s) => s.courses)
  const prior = { points: goal.priorPoints, average: goal.priorAverage }
  const { average, countedPoints } = gradeSummary(courses, prior)
  if (onlyWhenUsed && average === null && goal.target === null) return null

  const withoutPoints = courses.filter(
    (c) => c.gradeType === 'numeric' && !(Number(c.points) > 0),
  ).length
  const close = () => setEditing(null)

  return (
    <Section title="Grades">
      <Rows>
        <li className="flex min-h-12 items-center justify-between gap-4 py-2 text-[15px]">
          <span className="text-ink-muted">Average</span>
          <span className="text-end font-medium text-ink">
            {average === null
              ? 'No grades yet'
              : `${round(average)} over ${pointsText(countedPoints)}`}
          </span>
        </li>
        <li>
          {editing === 'target' ? (
            <TargetForm goal={goal} onClose={close} />
          ) : (
            <FactRow
              label="Target average"
              value={goal.target === null ? '' : String(goal.target)}
              empty="Set a target"
              open={false}
              onOpen={() => setEditing('target')}
            />
          )}
        </li>
        <li>
          {editing === 'prior' ? (
            <PriorForm goal={goal} onClose={close} />
          ) : (
            <FactRow
              label="Earlier semesters"
              value={
                goal.priorPoints > 0
                  ? `${goal.priorAverage} over ${pointsText(goal.priorPoints)}`
                  : ''
              }
              empty="Add average"
              open={false}
              onOpen={() => setEditing('prior')}
            />
          )}
        </li>
      </Rows>
      {goal.target === null ? null : (
        <p className="mt-1 text-[15px] font-medium text-ink">
          {targetText(neededForTarget(courses, goal.target, prior), goal.target)}
        </p>
      )}
      {withoutPoints > 0 ? (
        <p className="mt-1 text-sm text-ink-muted">
          {withoutPoints === 1
            ? '1 course has no points yet, so it is left out.'
            : `${withoutPoints} courses have no points yet, so they are left out.`}
        </p>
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
          Save
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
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
        if (value.trim() && target === null) return setError('Enter a number from 0 to 100')
        updateGradeGoal({ target })
        onClose()
      }}
    >
      <Field label="Target average" hint="Leave empty for no target" error={error}>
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
    if (priorAverage === null) return setError('Enter an average from 0 to 100')
    if (!priorPoints) return setError('Enter how many points it covers')
    updateGradeGoal({ priorAverage, priorPoints })
    onClose()
  }

  return (
    <GoalForm onClose={onClose} onSave={save}>
      <p className="text-sm text-ink-muted">
        For semesters that aren’t in Tollab. Both numbers are on your grade sheet.
      </p>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Average">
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
        <Field label="Points">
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
