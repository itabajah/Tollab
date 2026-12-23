import type { ReactNode } from 'react'
import { useSemester } from '@/hooks/useSemester'
import { useRoute } from '@/hooks/useRoute'
import { AppShell } from '@/features/layout/AppShell'
import { CoursePage } from '@/features/course/CoursePage'
import { CoursesPage } from '@/features/courses/CoursesPage'
import { ExamsPage } from '@/features/exams/ExamsPage'
import { FirstVisit } from '@/features/first-visit/FirstVisit'
import { SemesterPage } from '@/features/semester/SemesterPage'
import { TodayPage } from '@/features/today/TodayPage'
import { WeekPage } from '@/features/week/WeekPage'

function Screen(): ReactNode {
  const route = useRoute()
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
    case 'course':
      return <CoursePage key={route.courseId} courseId={route.courseId} focus={route.focus} />
  }
}

export default function App() {
  const semester = useSemester()
  return <AppShell>{semester ? <Screen key={semester.id} /> : <FirstVisit />}</AppShell>
}
