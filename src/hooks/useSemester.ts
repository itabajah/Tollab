import type { Course, Semester } from '@/domain/model'
import { useAppState } from '@/hooks/session'

/** The selected semester; undefined when there is none. */
export function useSemester(): Semester | undefined {
  return useAppState((s) => s.data.semesters.find((sem) => sem.id === s.currentSemesterId))
}

const NO_COURSES: Course[] = []

export function useCourses(): Course[] {
  return useSemester()?.courses ?? NO_COURSES
}
