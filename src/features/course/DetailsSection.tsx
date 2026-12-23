import { useState } from 'react'
import { VALIDATION_LIMITS as MAX, type Course, type GradeType } from '@/domain/model'
import { courseColorFromHue, hueFromColor } from '@/domain/colors'
import { useAppActions, useAppState } from '@/hooks/session'
import { useUndoable } from '@/hooks/useUndoable'
import { navigate } from '@/hooks/useRoute'
import { Button } from '@/components/ui/Button'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input, Select, TextArea } from '@/components/ui/Field'
import { Rows, Section } from '@/components/ui/Section'

type DetailKey =
  | 'name'
  | 'number'
  | 'points'
  | 'lecturer'
  | 'faculty'
  | 'location'
  | 'grade'
  | 'syllabus'
  | 'notes'

interface Detail {
  key: DetailKey
  label: string
  empty: string
  max: number
  long?: boolean
  check?: (value: string) => string | null
}

const isNumber = (v: string) => /^\d+(\.\d+)?$/.test(v)

const DETAILS: readonly Detail[] = [
  {
    key: 'name',
    label: 'Name',
    empty: 'Add name',
    max: MAX.COURSE_NAME_MAX,
    check: (v) => (v ? null : 'A course needs a name'),
  },
  { key: 'lecturer', label: 'Lecturer', empty: 'Add lecturer', max: MAX.COURSE_DETAIL_MAX },
  {
    key: 'points',
    label: 'Points',
    empty: 'Add points',
    max: MAX.COURSE_POINTS_MAX,
    check: (v) => (!v || isNumber(v) ? null : 'Enter a number, such as 5 or 3.5'),
  },
  {
    key: 'grade',
    label: 'Final grade',
    empty: 'Add grade',
    max: MAX.COURSE_GRADE_MAX,
    check: (v) => (!v || (isNumber(v) && Number(v) <= 100) ? null : 'Enter a grade from 0 to 100'),
  },
  { key: 'number', label: 'Course number', empty: 'Add number', max: MAX.COURSE_NUMBER_MAX },
  { key: 'faculty', label: 'Faculty', empty: 'Add faculty', max: MAX.COURSE_DETAIL_MAX },
  { key: 'location', label: 'Usual room', empty: 'Add room', max: MAX.COURSE_DETAIL_MAX },
  { key: 'notes', label: 'Notes', empty: 'Write a note', max: MAX.NOTES_MAX, long: true },
  { key: 'syllabus', label: 'Syllabus', empty: 'Add syllabus', max: MAX.NOTES_MAX, long: true },
]

const GRADE_TYPES: ReadonlyArray<{ value: GradeType; label: string }> = [
  { value: 'numeric', label: 'Yes' },
  { value: 'passFail', label: 'No, pass or fail' },
  { value: 'excluded', label: 'No, leave it out' },
]

export function DetailsSection({ course }: { course: Course }) {
  const { removeCourse } = useAppActions()
  const colorTheme = useAppState((s) => s.data.settings.colorTheme)
  const undoable = useUndoable()
  const [editing, setEditing] = useState<DetailKey | 'gradeType' | null>(null)

  return (
    <Section title="Details">
      <Rows>
        {DETAILS.flatMap((detail) => [
          <li key={detail.key}>
            {editing === detail.key ? (
              <DetailForm course={course} detail={detail} onClose={() => setEditing(null)} />
            ) : (
              <FactRow
                label={detail.label}
                value={course[detail.key]}
                empty={detail.empty}
                open={false}
                onOpen={() => setEditing(detail.key)}
              />
            )}
          </li>,
          detail.key === 'grade' ? (
            <li key="gradeType">
              {editing === 'gradeType' ? (
                <GradeTypeForm course={course} onClose={() => setEditing(null)} />
              ) : (
                <FactRow
                  label="In the average"
                  value={GRADE_TYPES.find((t) => t.value === course.gradeType)!.label}
                  open={false}
                  onOpen={() => setEditing('gradeType')}
                />
              )}
            </li>
          ) : null,
        ])}
        {colorTheme === 'mono' ? null : (
          <li className="py-3">
            <ColorSlider key={course.id} course={course} />
          </li>
        )}
      </Rows>
      <Button
        variant="danger"
        className="-ms-4 mt-4"
        onClick={() => {
          undoable(`Deleted ${course.name}`, () => removeCourse(course.id))
          navigate({ screen: 'courses' })
        }}
      >
        Delete course
      </Button>
    </Section>
  )
}

function GradeTypeForm({ course, onClose }: { course: Course; onClose: () => void }) {
  const { updateCourse } = useAppActions()
  const [value, setValue] = useState(course.gradeType)
  return (
    <form
      className="flex flex-col gap-3 py-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        updateCourse(course.id, (draft) => {
          draft.gradeType = value
        })
        onClose()
      }}
    >
      <Field label="In the average">
        {(id) => (
          <Select
            id={id}
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value as GradeType)}
          >
            {GRADE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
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

function DetailForm({
  course,
  detail,
  onClose,
}: {
  course: Course
  detail: Detail
  onClose: () => void
}) {
  const { updateCourse } = useAppActions()
  const [value, setValue] = useState(course[detail.key])
  const [error, setError] = useState<string | null>(null)
  const Control = detail.long ? TextArea : Input

  return (
    <form
      className="flex flex-col gap-3 py-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const next = value.trim()
        const problem = detail.check?.(next) ?? null
        if (problem) return setError(problem)
        updateCourse(course.id, (draft) => {
          draft[detail.key] = next
        })
        onClose()
      }}
    >
      <Field label={detail.label} error={error}>
        {(id) => (
          <Control
            id={id}
            dir="auto"
            autoFocus
            value={value}
            maxLength={detail.max}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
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

function ColorSlider({ course }: { course: Course }) {
  const { updateCourse } = useAppActions()
  return (
    <Field label="Color">
      {(id) => (
        <input
          id={id}
          type="range"
          min={0}
          max={359}
          value={hueFromColor(course.color)}
          onChange={(e) =>
            updateCourse(course.id, (draft) => {
              draft.color = courseColorFromHue(Number(e.target.value))
            })
          }
          className="hue-slider w-full"
        />
      )}
    </Field>
  )
}
