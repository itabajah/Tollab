import type { ReactNode } from 'react'
import { TIGHT_GAP_DAYS, type AnnotatedExamNode, type RoadmapStop as Stop } from '@/domain/examMode'
import { formatDay } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { courseColors } from '@/lib/courseColor'
import { t } from '@/lib/i18n'
import { examHref } from '@/lib/route'
import { OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { CheckIcon } from '@/components/ui/icons'
import { hoursText } from '@/features/study/useStudyActions'
import { countdown } from './countdown'
import type { Preparation } from './ExamRoadmap'

/** Exams this close get a warning color. */
const SOON_DAYS = 3

interface ExamActions {
  onHide: () => void
  onEdit?: () => void
  onDelete?: () => void
}

/** One exam day and the road from it to the next. */
export function RoadmapStop({
  stop,
  lastRow,
  current,
  preparation,
  actions,
}: {
  stop: Stop
  lastRow: boolean
  /** Today is between this stop and the next. */
  current: boolean
  preparation: (exam: AnnotatedExamNode) => Preparation
  actions: (exam: AnnotatedExamNode) => ExamActions
}) {
  const { exams, next } = stop
  const cards = exams.map((exam) => (
    <ExamCard key={exam.id} exam={exam} preparation={preparation(exam)} actions={actions(exam)} />
  ))
  return (
    <li
      className={cn(
        'relative flex min-w-0 flex-col',
        !lastRow && next?.direction !== 'down' && 'pb-20',
      )}
      style={{ gridRow: stop.row, gridColumn: stop.column }}
    >
      {exams.length === 1 ? (
        cards
      ) : (
        <div className="flex flex-col gap-1.5 rounded-card border border-line-strong p-1.5">
          <p
            className={cn(
              'px-1.5 text-sm font-medium',
              stop.clash ? 'text-warning-text' : 'text-ink-muted',
            )}
          >
            {stop.clash ? t.exams.clash(exams.length) : t.exams.sameDay(exams.length)}
          </p>
          {cards}
        </div>
      )}
      {next ? <Road way={next} passed={stop.daysUntil < 0} current={current} /> : null}
    </li>
  )
}

const ARROWS = { forward: 'M9 6l6 6-6 6', back: 'M15 6l-6 6 6 6', down: 'M6 9l6 6 6-6' }

function Road({
  way,
  passed,
  current,
}: {
  way: NonNullable<Stop['next']>
  passed: boolean
  current: boolean
}) {
  const { days, direction } = way
  const down = direction === 'down'
  const line = (
    <span
      aria-hidden="true"
      className={cn(
        'flex-1 rounded-full',
        down ? 'min-h-3 w-0.5' : 'h-0.5',
        passed && !current ? 'bg-line-strong' : 'bg-ink-muted',
      )}
    />
  )
  return (
    <div
      className={cn(
        'flex items-center',
        down ? 'min-h-20 flex-1 flex-col' : 'absolute top-9 w-22 -translate-y-1/2 px-0.5',
        direction === 'forward' && 'start-full',
        direction === 'back' && 'end-full flex-row-reverse',
      )}
    >
      {line}
      <span
        data-testid="gap"
        className={cn(
          'shrink-0 rounded-full border px-1.5 py-0.5 text-note leading-tight font-semibold whitespace-nowrap',
          passed && !current
            ? 'border-line text-ink-muted'
            : days <= TIGHT_GAP_DAYS
              ? 'border-warning-border bg-warning-bg text-warning-text'
              : 'border-line-strong text-ink',
        )}
      >
        {t.dates.days(days)}
        <span className="sr-only"> {t.exams.untilNext}</span>
      </span>
      {line}
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={cn(
          'shrink-0 rtl:-scale-x-100',
          down ? '-mt-2.5' : direction === 'back' ? '-me-2.5' : '-ms-2.5',
          passed && !current ? 'text-line-strong' : 'text-ink-muted',
        )}
      >
        <path d={ARROWS[direction]} />
      </svg>
    </div>
  )
}

function ExamCard({
  exam,
  preparation,
  actions,
}: {
  exam: AnnotatedExamNode
  preparation: Preparation
  actions: ExamActions
}) {
  const { isNext, state, daysUntil } = exam
  const passed = state === 'passed'
  const href = examHref(exam)
  const name = <bdi>{exam.name}</bdi>
  const nameClass = 'rounded-xs text-start font-semibold break-words hover:underline'
  const muted = isNext ? 'text-white/85' : passed ? 'text-ink-muted' : 'text-ink'
  return (
    <div
      data-state={isNext ? 'next' : state}
      {...courseColors(exam.color)}
      className={cn(
        'course-colors rounded-card border-2 p-3 text-sm',
        passed
          ? 'border-transparent bg-inset text-ink-muted'
          : isNext
            ? 'border-transparent bg-course-hero text-white'
            : exam.moed === 'B'
              ? // A second attempt is only outlined, as on the semester map.
                'border-course text-course-deep'
              : 'border-transparent bg-course-tint text-course-deep',
        exam.kind === 'custom' && !passed && 'border-dashed !border-course',
      )}
    >
      <div className="flex items-start gap-1">
        <span className="min-w-0 flex-1 text-body leading-snug">
          {href ? (
            <a href={href} className={nameClass}>
              {name}
            </a>
          ) : (
            <button type="button" onClick={actions.onEdit} className={nameClass}>
              {name}
            </button>
          )}
        </span>
        <span
          className={cn(
            '-me-0.5 -mt-3 -mb-2 shrink-0',
            isNext && '[&_button]:!text-white [&_button:hover]:!bg-white/15',
          )}
        >
          <OptionsMenu label={t.exams.options(`${exam.name} ${exam.label}`.trim())}>
            <OptionItem onSelect={actions.onHide}>{t.exams.leaveOut}</OptionItem>
            {actions.onEdit ? (
              <OptionItem onSelect={actions.onEdit}>{t.common.edit}</OptionItem>
            ) : null}
            {actions.onDelete ? (
              <OptionItem onSelect={actions.onDelete}>{t.common.delete}</OptionItem>
            ) : null}
          </OptionsMenu>
        </span>
      </div>
      {exam.label ? <bdi className="block">{exam.label}</bdi> : null}
      <p className={cn('mt-1.5', muted)}>
        {[formatDay(exam.date), exam.start].filter(Boolean).join(t.common.comma)}
      </p>
      <p className="mt-0.5 flex items-center gap-1 font-semibold">
        {passed ? <CheckIcon width={15} height={15} /> : null}
        {isNext && daysUntil <= SOON_DAYS ? (
          <span className="rounded-xs bg-warning-bg px-1.5 text-warning-text">
            {countdown(daysUntil)}
          </span>
        ) : (
          countdown(daysUntil)
        )}
      </p>
      {passed ? null : <Prepare {...preparation} />}
    </div>
  )
}

function Prepare({ studied, hours, toWatch }: Preparation): ReactNode {
  if (hours === 0 && toWatch === 0) return null
  return (
    <div className="mt-2 flex flex-col gap-1">
      {hours > 0 ? (
        <>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-current/20">
            <span
              className="block h-full rounded-full bg-current"
              style={{ width: `${Math.min(100, (studied / hours) * 100)}%` }}
            />
          </span>
          <span>{t.exams.studied(studied > 0 ? hoursText(studied) : '0', hoursText(hours))}</span>
        </>
      ) : null}
      {toWatch > 0 ? <span>{t.common.toWatch(toWatch)}</span> : null}
    </div>
  )
}
