import { useState } from 'react'
import { VALIDATION_LIMITS as MAX, type Course, type GradeType } from '@/domain/model'
import { courseColorFromHue, hueFromColor } from '@/domain/colors'
import { useAppActions, useAppState } from '@/hooks/session'
import { useOpenForms } from '@/hooks/useOpenForms'
import { useUndoable } from '@/hooks/useUndoable'
import { navigate } from '@/hooks/useRoute'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input, Select, TextArea } from '@/components/ui/Field'
import { Rows, Section } from '@/components/ui/Section'
import { t } from '@/lib/i18n'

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
  max: number
  long?: boolean
  check?: (value: string) => string | null
}

const isNumber = (v: string) => /^\d+(\.\d+)?$/.test(v)

const DETAILS: readonly Detail[] = [
  {
    key: 'name',
    max: MAX.COURSE_NAME_MAX,
    check: (v) => (v ? null : t.course.needsName),
  },
  { key: 'lecturer', max: MAX.COURSE_DETAIL_MAX },
  {
    key: 'points',
    max: MAX.COURSE_POINTS_MAX,
    check: (v) => (!v || isNumber(v) ? null : t.course.enterNumber),
  },
  {
    key: 'grade',
    max: MAX.COURSE_GRADE_MAX,
    check: (v) => (!v || (isNumber(v) && Number(v) <= 100) ? null : t.course.enterGrade),
  },
  { key: 'number', max: MAX.COURSE_NUMBER_MAX },
  { key: 'faculty', max: MAX.COURSE_DETAIL_MAX },
  { key: 'location', max: MAX.COURSE_DETAIL_MAX },
  { key: 'notes', max: MAX.NOTES_MAX, long: true },
  { key: 'syllabus', max: MAX.NOTES_MAX, long: true },
]

const GRADE_TYPES: readonly GradeType[] = ['numeric', 'passFail', 'excluded']

export function DetailsSection({ course }: { course: Course }) {
  const { removeCourse } = useAppActions()
  const colorTheme = useAppState((s) => s.data.settings.colorTheme)
  const undoable = useUndoable()
  const confirm = useConfirm()
  /** By the key of the detail, or 'gradeType'. */
  const forms = useOpenForms()

  const remove = async () => {
    const agreed = await confirm({
      title: t.common.askDelete(course.name),
      message: t.course.deleteText,
      confirmLabel: t.course.delete,
      dangerous: true,
    })
    if (!agreed) return
    undoable(t.common.deleted(course.name), () => removeCourse(course.id))
    navigate({ screen: 'courses' })
  }

  return (
    <Section title={t.course.details}>
      <Rows>
        {DETAILS.flatMap((detail) => [
          <li key={detail.key}>
            {forms.has(detail.key) ? (
              <DetailForm course={course} detail={detail} onClose={() => forms.close(detail.key)} />
            ) : (
              <FactRow
                label={t.course.fields[detail.key].label}
                value={course[detail.key]}
                empty={t.course.fields[detail.key].empty}
                open={false}
                onOpen={() => forms.open(detail.key)}
              />
            )}
          </li>,
          detail.key === 'grade' ? (
            <li key="gradeType">
              {forms.has('gradeType') ? (
                <GradeTypeForm course={course} onClose={() => forms.close('gradeType')} />
              ) : (
                <FactRow
                  label={t.course.inAverage}
                  value={t.course.gradeTypes[course.gradeType]}
                  open={false}
                  onOpen={() => forms.open('gradeType')}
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
      <Button variant="danger" className="-ms-4 mt-4" onClick={() => void remove()}>
        {t.course.delete}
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
      <Field label={t.course.inAverage}>
        {(id) => (
          <Select
            id={id}
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value as GradeType)}
          >
            {GRADE_TYPES.map((type) => (
              <option key={type} value={type}>
                {t.course.gradeTypes[type]}
              </option>
            ))}
          </Select>
        )}
      </Field>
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
      <Field label={t.course.fields[detail.key].label} error={error}>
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
          {t.common.save}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
      </div>
    </form>
  )
}

function ColorSlider({ course }: { course: Course }) {
  const { updateCourse } = useAppActions()
  return (
    <Field label={t.common.color}>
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
