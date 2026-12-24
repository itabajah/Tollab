import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { SemesterViews } from '@/features/layout/SemesterViews'
import { SemesterMenu } from '@/features/semesters/SemesterMenu'
import { StudyPlanSection } from '@/features/study/StudyPlanSection'
import { t } from '@/lib/i18n'
import { ExamRoadmap } from './ExamRoadmap'

export function ExamsPage() {
  const semester = useSemester()
  const now = useNow()
  const wide = useMediaQuery('(min-width: 1024px)')
  if (!semester) return null
  return (
    <Page>
      <PageHeader title={t.exams.title}>
        <SemesterMenu className="-me-3 font-medium" />
      </PageHeader>
      {wide ? null : <SemesterViews />}
      <ExamRoadmap key={semester.id} semester={semester} now={now} />
      <StudyPlanSection key={semester.id} semester={semester} now={now} />
    </Page>
  )
}
