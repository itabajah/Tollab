import type { ReactNode } from 'react'
import { useSemester } from '@/hooks/useSemester'
import { useRoute } from '@/hooks/useRoute'
import { AppShell } from '@/features/layout/AppShell'
import { AssistantPage } from '@/features/assistant/AssistantPage'
import { CoursePage } from '@/features/course/CoursePage'
import { CoursesPage } from '@/features/courses/CoursesPage'
import { ExamsPage } from '@/features/exams/ExamsPage'
import { FirstVisit } from '@/features/first-visit/FirstVisit'
import { ImportPage } from '@/features/import/ImportPage'
import { SemesterPage } from '@/features/semester/SemesterPage'
import { TodayPage } from '@/features/today/TodayPage'
import { WeekPage } from '@/features/week/WeekPage'
import { StatisticsPage } from '@/features/statistics/StatisticsPage'
import type { Route } from '@/lib/route'

function Screen(): ReactNode {
  const route = useRoute()
  const semester = useSemester()
  // The only screen that is of use before there is a semester.
  if (route.screen === 'import') return <ImportPage />
  if (!semester) return <FirstVisit />
  return <SemesterScreen key={semester.id} route={route} />
}

function SemesterScreen({ route }: { route: Exclude<Route, { screen: 'import' }> }): ReactNode {
  switch (route.screen) {
    case 'today':
      return <TodayPage />
    case 'week':
      return <WeekPage />
    case 'semester':
      return <SemesterPage />
    case 'exams':
      return <ExamsPage />
    case 'courses':
      return <CoursesPage />
    case 'statistics':
      return <StatisticsPage />
    case 'assistant':
      return <AssistantPage />
    case 'course':
      return <CoursePage key={route.courseId} courseId={route.courseId} focus={route.focus} />
  }
}

export default function App() {
  return (
    <AppShell>
      <Screen />
    </AppShell>
  )
}
