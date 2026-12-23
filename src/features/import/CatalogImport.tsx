import type { Semester } from '@/domain/model'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'
import { ImportStatus } from './ImportStatus'
import type { ScheduleImport } from './useScheduleImport'

/** What the Technion publishes: details of the courses that are here, and new courses. */
export function CatalogImport({
  schedule: { read, busy, statusOf },
  semester,
}: {
  schedule: ScheduleImport
  semester: Semester
}) {
  const { openAddCourse } = useAppDialogs()

  const update = () =>
    void read(
      'catalog',
      'Fetching course data from the Technion catalog…',
      'Could not fetch course data.',
      async (importers) => ({ semesters: [await importers.readCatalogFor(semester)], skipped: [] }),
    )

  return (
    <div>
      <p className="mb-3 text-[15px] text-ink-muted">
        Check again when the Technion publishes exam dates. It fills in missing points, lecturers,
        exams and semester dates, and shows exams that moved. You can also find a course there and
        add it with its classes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || semester.courses.length === 0} onClick={update}>
          Look for updates
        </Button>
        <Button onClick={openAddCourse}>Find a course</Button>
      </div>
      <ImportStatus {...statusOf('catalog')} />
    </div>
  )
}
