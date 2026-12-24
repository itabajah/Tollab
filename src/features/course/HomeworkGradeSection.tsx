import { useState } from 'react'
import { VALIDATION_LIMITS, type Course, type HomeworkGroup } from '@/domain/model'
import { namesGroup, removeGroup, saveGroup } from '@/domain/homeworkGroups'
import { newId } from '@/domain/ids'
import { useAppActions } from '@/hooks/session'
import { useOpenForms } from '@/hooks/useOpenForms'
import { useUndoable } from '@/hooks/useUndoable'
import { Button } from '@/components/ui/Button'
import { Chip, Choices } from '@/components/ui/Chips'
import { FactRow } from '@/components/ui/FactRow'
import { Field, Input } from '@/components/ui/Field'
import { Foldable } from '@/components/ui/Foldable'
import { AddRow, EmptyNote, Rows, Section } from '@/components/ui/Section'
import { t } from '@/lib/i18n'
import { readNumber } from '@/lib/readNumber'
import { GroupProgress } from './GroupProgress'

const NEW_GROUP = 'new group'
const MIN_EXAM = 'min exam'

/** What the homework counts for in the final grade, by the rules the user copied from the syllabus. */
export function HomeworkGradeSection({ course, now }: { course: Course; now: Date }) {
  /** By the id of a group, NEW_GROUP or MIN_EXAM. */
  const forms = useOpenForms()
  const { homeworkGroups: groups, homeworkMinExam } = course

  return (
    <Section title={t.magen.title}>
      {groups.length === 0 ? <EmptyNote>{t.magen.help}</EmptyNote> : null}
      <Rows>
        {groups.map((group) => (
          <li key={group.id}>
            <button
              type="button"
              aria-expanded={forms.isOpen(group.id)}
              onClick={() => forms.toggle(group.id)}
              className="block min-h-12 w-full rounded-xs py-3 text-start"
            >
              <GroupProgress course={course} group={group} now={now} />
              {group.total === null && group.required === null ? (
                <span className="mt-1 block text-sm font-medium text-ink underline underline-offset-[3px]">
                  {t.magen.addRules}
                </span>
              ) : null}
            </button>
            {forms.has(group.id) ? (
              <Foldable open={forms.isOpen(group.id)}>
                <GroupForm course={course} group={group} onClose={() => forms.close(group.id)} />
              </Foldable>
            ) : null}
          </li>
        ))}
        {groups.length > 0 || homeworkMinExam !== null ? (
          <li>
            {forms.has(MIN_EXAM) ? (
              <MinExamForm course={course} onClose={() => forms.close(MIN_EXAM)} />
            ) : (
              <FactRow
                label={t.magen.minExam}
                value={homeworkMinExam === null ? '' : String(homeworkMinExam)}
                empty={t.magen.addMinExam}
                open={false}
                onOpen={() => forms.open(MIN_EXAM)}
              />
            )}
          </li>
        ) : null}
      </Rows>
      {forms.has(NEW_GROUP) ? (
        <GroupForm course={course} onClose={() => forms.close(NEW_GROUP)} />
      ) : (
        <AddRow onClick={() => forms.open(NEW_GROUP)}>
          {groups.length === 0 ? t.magen.add : t.magen.addAnother}
        </AddRow>
      )}
    </Section>
  )
}

const COUNT_MAX = 100
const asText = (value: number | null) => (value === null ? '' : String(value))

/** Null when it is empty, undefined when it isn't a whole number. */
function readCount(text: string): number | null | undefined {
  if (!text.trim()) return null
  const value = readNumber(text, COUNT_MAX)
  return value !== null && Number.isInteger(value) ? value : undefined
}

function GroupForm({
  course,
  group,
  onClose,
}: {
  course: Course
  /** Left out for a new one. */
  group?: HomeworkGroup
  onClose: () => void
}) {
  const { updateCourse } = useAppActions()
  const undoable = useUndoable()
  const [name, setName] = useState(group?.name ?? '')
  const [total, setTotal] = useState(asText(group?.total ?? null))
  const [required, setRequired] = useState(asText(group?.required ?? null))
  const [weight, setWeight] = useState(asText(group?.weight ?? null))
  const [rule, setRule] = useState<HomeworkGroup['rule']>(group?.rule ?? '')
  const [elsewhere, setElsewhere] = useState(asText(group?.doneElsewhere || null))
  /** Homework put in or taken out by hand, by id. */
  const [picked, setPicked] = useState<Readonly<Record<string, boolean>>>({})
  const [error, setError] = useState<string | null>(null)

  const others = new Set(course.homeworkGroups.filter((g) => g.id !== group?.id).map((g) => g.id))
  const homework = course.homework.filter((hw) => !others.has(hw.groupId))
  const isIn = (hw: Course['homework'][number]) =>
    picked[hw.id] ?? (group ? hw.groupId === group.id : namesGroup(hw.title, name))

  const save = () => {
    const counts = [total, required, elsewhere].map(readCount)
    const [given, needed, before] = counts
    if (!name.trim()) return setError(t.magen.enterName)
    if (given === undefined || needed === undefined || before === undefined)
      return setError(t.magen.enterCount)
    if (given !== null && needed !== null && needed > given) return setError(t.magen.tooMany)
    if (weight.trim() && readNumber(weight, 100) === null) return setError(t.magen.enterWeight)
    const next: HomeworkGroup = {
      id: group?.id ?? newId(),
      name: name.trim(),
      total: given,
      required: needed,
      weight: readNumber(weight, 100),
      rule,
      doneElsewhere: before ?? 0,
    }
    updateCourse(course.id, (draft) =>
      saveGroup(draft, next, new Set(homework.filter(isIn).map((hw) => hw.id))),
    )
    onClose()
  }

  const numbers = [
    { label: t.magen.total, value: total, set: setTotal },
    { label: t.magen.required, value: required, set: setRequired },
    { label: t.magen.weight, value: weight, set: setWeight },
    { label: t.magen.elsewhere, value: elsewhere, set: setElsewhere },
  ]

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-card bg-inset p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Field label={t.magen.name}>
        {(id) => (
          <Input
            id={id}
            dir="auto"
            autoFocus={!group}
            autoComplete="off"
            value={name}
            maxLength={VALIDATION_LIMITS.HOMEWORK_GROUP_NAME_MAX}
            placeholder={t.magen.nameExample}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] items-end gap-4">
        {numbers.map(({ label, value, set }) => (
          <Field key={label} label={label}>
            {(id) => (
              <Input
                id={id}
                inputMode="decimal"
                autoComplete="off"
                value={value}
                onChange={(e) => {
                  set(e.target.value)
                  setError(null)
                }}
              />
            )}
          </Field>
        ))}
      </div>
      <Choices label={t.magen.rule}>
        {(['magen', 'takef', ''] as const).map((value) => (
          <Chip key={value} selected={rule === value} onClick={() => setRule(value)}>
            {t.magen.ruleChoices[value || 'unknown']}
          </Chip>
        ))}
      </Choices>
      {homework.length > 0 ? (
        <Choices label={t.magen.which}>
          {homework.map((hw) => (
            <Chip
              key={hw.id}
              selected={isIn(hw)}
              onClick={() => setPicked((p) => ({ ...p, [hw.id]: !isIn(hw) }))}
            >
              <bdi className="truncate">{hw.title}</bdi>
            </Chip>
          ))}
        </Choices>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {t.common.save}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
        {group ? (
          <Button
            variant="danger"
            className="ms-auto"
            onClick={() =>
              undoable(t.magen.deleted(group.name), () =>
                updateCourse(course.id, (draft) => removeGroup(draft, group.id)),
              )
            }
          >
            {t.common.delete}
          </Button>
        ) : null}
      </div>
    </form>
  )
}

function MinExamForm({ course, onClose }: { course: Course; onClose: () => void }) {
  const { updateCourse } = useAppActions()
  const [value, setValue] = useState(asText(course.homeworkMinExam))
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="flex flex-col gap-3 py-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const grade = readNumber(value, 100)
        if (value.trim() && grade === null) return setError(t.magen.enterMinExam)
        updateCourse(course.id, (draft) => {
          draft.homeworkMinExam = grade
        })
        onClose()
      }}
    >
      <Field label={t.magen.minExam} hint={t.magen.minExamHint} error={error}>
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
