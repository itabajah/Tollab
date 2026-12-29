import type { ReactNode } from 'react'
import type { ChangeEffect, ClassTime, StudyShift } from '@/domain/assistant'
import { classLabel } from '@/domain/classType'
import { Button } from '@/components/ui/Button'
import { CheckIcon } from '@/components/ui/icons'
import { useAssistant } from '@/hooks/assistantContext'
import { cn } from '@/lib/cn'
import { formatDay, formatDuration } from '@/lib/dates'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { courseHref, routeHref } from '@/lib/route'
import type { ChangeCard } from '@/store/assistantController'
import { PHONE_SIZE } from './phoneSize'

type TitleKey = keyof typeof t.assistant.did

function titleKey(effect: ChangeEffect): TitleKey {
  switch (effect.kind) {
    case 'homework':
      return effect.action
    case 'examDate':
      return 'examDate'
    case 'dayOff':
      return effect.off ? 'dayOff' : 'dayOn'
    case 'examHours':
    case 'weekdayHours':
      return 'hours'
    case 'homeworkRules':
      return 'rules'
    case 'minExam':
      return 'minExam'
    case 'classTime':
      return 'classTime'
    case 'recordings':
      return effect.watched ? 'watched' : 'unwatched'
    case 'course':
      return 'course'
  }
}

/** Where to see what was changed. */
function placeHref(effect: ChangeEffect): string | null {
  switch (effect.kind) {
    case 'homework':
    case 'examDate': {
      const { courseId, itemId } = effect
      if (!courseId || (effect.kind === 'homework' && effect.action === 'deleted')) return null
      if (effect.kind === 'examDate' && effect.exam !== 'midterm')
        return courseHref(courseId, { kind: 'exam', moed: effect.exam })
      const kind = effect.kind === 'homework' ? 'homework' : 'midterm'
      return courseHref(courseId, itemId ? { kind, id: itemId } : undefined)
    }
    case 'recordings':
      return effect.courseId ? courseHref(effect.courseId, { kind: 'recordings' }) : null
    case 'homeworkRules':
    case 'minExam':
    case 'classTime':
    case 'course':
      return effect.courseId ? courseHref(effect.courseId) : null
    default:
      return routeHref({ screen: 'exams' })
  }
}

const duration = (hours: number) => formatDuration(hours * 60)

/** More days than this say little, and the plan itself shows them. */
const SHIFT_DAYS_MAX = 3

function Shift({ shift }: { shift: StudyShift }) {
  const days = shift.days.length <= SHIFT_DAYS_MAX ? shift.days : []
  return (
    <>
      {days.map(({ date, hours }) => (
        <span key={date} className="block">
          {formatDay(date)}
          {': '}
          {hours > 0 ? t.assistant.more(duration(hours)) : t.assistant.less(duration(-hours))}
        </span>
      ))}
      {shift.missing > 0 ? (
        <span className="block text-warning-text">
          {t.assistant.missing(duration(shift.missing))}
        </span>
      ) : null}
    </>
  )
}

function When({ date, time }: { date: string; time?: string | undefined }) {
  return (
    <>
      {formatDay(date)}
      {time ? (
        <>
          {t.common.comma}
          <bdi>{time}</bdi>
        </>
      ) : null}
    </>
  )
}

/** What the change replaces, so that the student can tell a wrong date from a new one. */
function Before({ was }: { was: Extract<ChangeEffect, { kind: 'homework' }>['was'] }) {
  if (!was) return null
  const { title, date, time } = was
  return (
    <span className="block">
      {fill(t.assistant.insteadOf, {
        before: (
          <>
            {title ? <bdi>{title}</bdi> : null}
            {title && date ? t.common.comma : null}
            {date ? <When date={date} time={time} /> : null}
          </>
        ),
      })}
    </span>
  )
}

const classWhen = ({ day, start, end }: ClassTime) =>
  t.dates.weekdayTime(day, t.dates.range(start, end))

/** More recordings than this are counted: the names of a whole list say little. */
const NAMES_MAX = 3

function CourseDetail({ effect }: { effect: Extract<ChangeEffect, { kind: 'course' }> }) {
  const { course, number, classes, moedA, moedB, someStudents } = effect
  return (
    <>
      <bdi>{course}</bdi>
      {number ? (
        <>
          {t.common.comma}
          <bdi>{number}</bdi>
        </>
      ) : null}
      {classes.map((slot, i) => (
        <span key={i} className="block">
          {classWhen(slot)}
          {classLabel(slot) ? (
            <>
              {t.common.comma}
              <bdi>{classLabel(slot)}</bdi>
            </>
          ) : null}
        </span>
      ))}
      {classes.length === 0 ? <span className="block">{t.assistant.noClasses}</span> : null}
      {(['A', 'B'] as const).map((moed) => {
        const date = moed === 'A' ? moedA : moedB
        return date ? (
          <span key={moed} className="block">
            {t.exam.moed(moed)}
            {': '}
            {formatDay(date)}
          </span>
        ) : null
      })}
      {someStudents ? (
        <span className="block font-medium text-warning-text">{t.courses.someStudents}</span>
      ) : null}
    </>
  )
}

function Detail({ effect }: { effect: ChangeEffect }): ReactNode {
  switch (effect.kind) {
    case 'homework':
      return (
        <>
          <bdi>{effect.title}</bdi>
          {t.common.comma}
          <bdi>{effect.course}</bdi>
          {effect.dueDate ? (
            <span className="block">
              <When date={effect.dueDate} time={effect.dueTime} />
            </span>
          ) : effect.was?.date ? (
            <span className="block">{t.homework.noDueDate}</span>
          ) : null}
          <Before was={effect.was} />
        </>
      )
    case 'examDate':
      return (
        <>
          <bdi>{effect.course}</bdi>
          {t.common.comma}
          {effect.exam === 'midterm' ? t.exam.midterm : t.exam.moed(effect.exam)}
          <span className="block">
            <When date={effect.date} time={effect.start} />
          </span>
          <Before was={effect.was} />
        </>
      )
    case 'homeworkRules': {
      const { total, required, weight, rule } = effect
      const facts = [
        t.assistant.handIn(required, total),
        weight === null ? '' : t.magen.worth(weight),
        rule ? t.magen.ruleChoices[rule] : '',
      ].filter(Boolean)
      return (
        <>
          <bdi>{effect.name}</bdi>
          {t.common.comma}
          <bdi>{effect.course}</bdi>
          {facts.map((fact) => (
            <span key={fact} className="block">
              {fact}
            </span>
          ))}
        </>
      )
    }
    case 'minExam':
      return (
        <>
          <bdi>{effect.course}</bdi>
          {': '}
          {effect.grade}
        </>
      )
    case 'dayOff':
      return (
        <>
          {formatDay(effect.date)}
          <Shift shift={effect.shift} />
        </>
      )
    case 'examHours':
      return (
        <>
          <bdi>{effect.exam}</bdi>
          {': '}
          {duration(effect.hours)}
          <Shift shift={effect.shift} />
        </>
      )
    case 'weekdayHours':
      return (
        <>
          {t.dates.weekday(effect.weekday)}
          {': '}
          {duration(effect.hours)}
          <Shift shift={effect.shift} />
        </>
      )
    case 'classTime': {
      const label = classLabel(effect.class)
      return (
        <>
          <bdi>{effect.course}</bdi>
          {label ? (
            <>
              {t.common.comma}
              <bdi>{label}</bdi>
            </>
          ) : null}
          <span className="block">{classWhen(effect.class)}</span>
          <span className="block">
            {fill(t.assistant.insteadOf, { before: classWhen(effect.before) })}
          </span>
        </>
      )
    }
    case 'recordings': {
      const { names, course } = effect
      const shown = names.length <= NAMES_MAX ? names : []
      return (
        <>
          <bdi>{course}</bdi>
          {shown.map((name, i) => (
            <span key={i} className="block">
              <bdi>{name}</bdi>
            </span>
          ))}
          {shown.length === 0 ? (
            <span className="block">{t.today.recordings(names.length)}</span>
          ) : null}
        </>
      )
    }
    case 'course':
      return <CourseDetail effect={effect} />
  }
}

/** One change of the assistant: what it is, and the buttons to undo or to decide. */
export function ChangeCardView({ messageId, card }: { messageId: string; card: ChangeCard }) {
  const assistant = useAssistant()
  if (!assistant) return null
  const { id, effect, state, doubt } = card
  const key = titleKey(effect)
  const deletes = card.change.type === 'delete_homework'
  const done = state === 'done'
  const href = done ? placeHref(effect) : null
  const ended = {
    undone: t.assistant.undone,
    skipped: t.assistant.skipped,
    impossible: t.assistant.impossible,
  }
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-line bg-panel px-3.5 py-2.5">
      {done ? (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success-bg text-success-text">
          <CheckIcon />
        </span>
      ) : null}
      <span
        className={cn(
          'min-w-[min(10rem,100%)] flex-1 break-words',
          !done && state !== 'waiting' && 'opacity-60',
        )}
      >
        <span className="block text-body font-semibold text-ink">
          {href ? (
            <a
              href={href}
              // On a phone the link reaches past its line, far enough for a thumb.
              className="underline decoration-line-strong underline-offset-4 max-lg:-my-3.5 max-lg:inline-block max-lg:py-3.5"
            >
              {t.assistant.did[key]}
            </a>
          ) : done ? (
            t.assistant.did[key]
          ) : (
            t.assistant.would[key]
          )}
        </span>
        <span className="block text-sm text-ink-muted">
          <Detail effect={effect} />
          {doubt && (done || state === 'waiting') ? (
            <span className="block font-medium text-warning-text">{t.assistant.doubts[doubt]}</span>
          ) : null}
        </span>
      </span>
      {state === 'waiting' ? (
        <span className="flex max-w-full flex-wrap gap-1">
          <Button
            size="sm"
            className={PHONE_SIZE}
            variant={deletes ? 'danger' : 'secondary'}
            onClick={() => assistant.accept(messageId, id)}
          >
            {deletes ? t.common.delete : t.assistant.accept}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={PHONE_SIZE}
            onClick={() => assistant.skip(messageId, id)}
          >
            {deletes ? t.assistant.keep : t.assistant.skip}
          </Button>
        </span>
      ) : done ? (
        assistant.canUndo(id) ? (
          <Button size="sm" className={PHONE_SIZE} onClick={() => assistant.undo(messageId, id)}>
            {t.common.undo}
          </Button>
        ) : null
      ) : (
        <span className="text-sm text-ink-muted">{ended[state]}</span>
      )}
    </li>
  )
}
