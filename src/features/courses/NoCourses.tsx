import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'

/** What Today and Courses show while the semester is empty. */
export function NoCourses() {
  const { openAddCourse, openImport } = useAppDialogs()
  return (
    <div className="flex max-w-md flex-col gap-4">
      <h2 className="text-2xl font-bold text-ink">No courses yet</h2>
      <p className="text-ink-muted">
        Import your schedule from Cheesefork to get classes, rooms and exams at once, or add courses
        one by one.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => openImport()}>
          Import from Cheesefork
        </Button>
        <Button onClick={openAddCourse}>Add a course</Button>
      </div>
    </div>
  )
}
