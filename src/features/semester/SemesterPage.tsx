import { useMemo, useState } from 'react'
import { semesterMap } from '@/domain/semesterMap'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { SemesterMenu } from '@/features/semesters/SemesterMenu'
import { Button } from '@/components/ui/Button'
import { EmptyNote, TextButton } from '@/components/ui/Section'
import { StudyPlanSection } from '@/features/study/StudyPlanSection'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { CalendarExportDialog } from './CalendarExportDialog'
import { ExamPlan } from './ExamPlan'
import { SemesterMap } from './SemesterMap'

export function SemesterPage() {
  const semester = useSemester()
  const now = useNow()
  const wide = useMediaQuery('(min-width: 1024px)')
  const { openEditSemester } = useAppDialogs()
  const [exporting, setExporting] = useState(false)
  const weeks = useMemo(() => (semester ? semesterMap(semester, now) : []), [semester, now])
  if (!semester) return null

  return (
    <Page>
      <PageHeader title="Semester">
        <SemesterMenu className="-me-3 font-medium" />
      </PageHeader>
      {semester.startDate && semester.endDate ? null : (
        <p className="mt-2 text-[15px] text-ink-muted">
          Tollab doesn't know when classes start and end.{' '}
          <TextButton className="!text-[15px]" onClick={openEditSemester}>
            Add the dates
          </TextButton>
        </p>
      )}
      <div className="mt-4">
        {semester.courses.length === 0 || weeks.length === 0 ? (
          <EmptyNote>
            Homework and exams with a date show up here, week by week for every course.
          </EmptyNote>
        ) : (
          <SemesterMap semester={semester} weeks={weeks} sideways={wide} />
        )}
      </div>
      <ExamPlan semester={semester} now={now} />
      <StudyPlanSection key={semester.id} semester={semester} now={now} />
      <Button className="mt-8" onClick={() => setExporting(true)}>
        Export to calendar
      </Button>
      <CalendarExportDialog semester={semester} open={exporting} onOpenChange={setExporting} />
    </Page>
  )
}
