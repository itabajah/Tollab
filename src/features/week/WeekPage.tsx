import { useState } from 'react'
import { semesterWeek } from '@/domain/semesterMap'
import { addDays, formatShortDate, formatYmd, weekRangeFor } from '@/lib/dates'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { IconButton } from '@/components/ui/IconButton'
import { EmptyNote, TextButton } from '@/components/ui/Section'
import { BackIcon, ForwardIcon } from '@/components/ui/icons'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { WeekGrid } from './WeekGrid'

export function WeekPage() {
  const semester = useSemester()
  const now = useNow()
  const { openAddCourse } = useAppDialogs()
  /** Weeks from the current one. */
  const [offset, setOffset] = useState(0)
  if (!semester) return null

  const weekOf = addDays(now, offset * 7)
  const { start, end } = weekRangeFor(weekOf)
  // A semester that starts or ends midweek still counts that week.
  const week = semesterWeek(semester, end) ?? semesterWeek(semester, start)
  const range = `${formatShortDate(formatYmd(start))} to ${formatShortDate(formatYmd(end))}`
  const types = new Set(semester.courses.flatMap((c) => c.schedule.map((slot) => slot.type)))

  return (
    <Page>
      <PageHeader title={week ? `Week ${week.number}` : offset === 0 ? 'This week' : range}>
        {week || offset === 0 ? <span className="me-2 text-sm text-ink-muted">{range}</span> : null}
        {offset !== 0 ? (
          <TextButton className="me-2" onClick={() => setOffset(0)}>
            This week
          </TextButton>
        ) : null}
        <IconButton
          variant="ghost"
          aria-label="Previous week"
          onClick={() => setOffset((o) => o - 1)}
        >
          <BackIcon />
        </IconButton>
        <IconButton variant="ghost" aria-label="Next week" onClick={() => setOffset((o) => o + 1)}>
          <ForwardIcon />
        </IconButton>
      </PageHeader>
      <div className="mt-4">
        <WeekGrid semester={semester} now={now} weekOf={weekOf} />
      </div>
      {semester.courses.length === 0 ? (
        <EmptyNote>
          No courses yet.{' '}
          <TextButton className="!text-body" onClick={openAddCourse}>
            Add a course
          </TextButton>
        </EmptyNote>
      ) : null}
      {types.has('tutorial') && types.size > 1 ? (
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-3.5 w-5 rounded-[4px] bg-line-strong" />
            Lecture
          </span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3.5 w-5 rounded-[4px] border-2 border-line-strong"
            />
            Tutorial
          </span>
        </p>
      ) : null}
    </Page>
  )
}
