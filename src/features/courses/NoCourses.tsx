import { useAppDialogs } from '@/features/app/useAppDialogs'
import { navigate } from '@/hooks/useRoute'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'

/** What Today and Courses show while the semester is empty. */
export function NoCourses() {
  const { openAddCourse } = useAppDialogs()
  return (
    <div className="settle-in flex max-w-md flex-col gap-4">
      <h2 className="text-2xl font-bold text-ink">{t.courses.noCourses}</h2>
      <p className="text-ink-muted">{t.courses.noCoursesText}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => navigate({ screen: 'import' })}>
          {t.courses.importCheesefork}
        </Button>
        <Button onClick={openAddCourse}>{t.courses.add}</Button>
      </div>
    </div>
  )
}
