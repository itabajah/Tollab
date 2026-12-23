import { useId, type ReactNode } from 'react'
import { useSemester } from '@/hooks/useSemester'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { BackIcon } from '@/components/ui/icons'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { routeHref } from '@/lib/route'
import { CatalogImport } from './CatalogImport'
import { CheeseforkImport } from './CheeseforkImport'
import { ImportPreview } from './ImportPreview'
import { MoodleImport } from './MoodleImport'
import { useScheduleImport } from './useScheduleImport'

/** Every way to fill Tollab from somewhere else. */
export function ImportPage() {
  const semester = useSemester()
  const wide = useMediaQuery('(min-width: 1024px)')
  const schedule = useScheduleImport()

  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        {/* The sidebar is the way back in a wide window, once there is one. */}
        {wide && semester ? null : (
          <a
            href={routeHref({ screen: semester ? 'courses' : 'today' })}
            className="-ms-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-control pe-2 text-[15px] text-ink"
          >
            <BackIcon />
            {semester ? 'Courses' : 'Back'}
          </a>
        )}
        <PageHeader title="Import" />
        <p className="mt-2 mb-6 text-ink-muted">
          You always see what was found, and choose what to keep, before anything is saved.
        </p>
        <div className="flex flex-col gap-4">
          <Option title="Cheesefork" gives="Courses, class times, rooms and exams">
            <CheeseforkImport schedule={schedule} />
          </Option>
          {semester ? (
            <>
              <Option title="Technion catalog" gives="Exam dates and course details">
                <CatalogImport schedule={schedule} semester={semester} />
              </Option>
              <Option title="Moodle" gives="Homework and its due dates">
                <MoodleImport onDone={() => {}} />
              </Option>
            </>
          ) : (
            <p className="text-[15px] text-ink-muted">
              Once your courses are in, you can add homework from Moodle and check for new exam
              dates here too.
            </p>
          )}
        </div>
      </div>
      {schedule.preview ? (
        <ImportPreview
          semesters={schedule.preview}
          onImport={schedule.save}
          onCancel={schedule.cancel}
        />
      ) : null}
    </Page>
  )
}

function Option({ title, gives, children }: { title: string; gives: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rounded-card border border-line bg-panel p-5">
      <h2 id={id} className="text-lg font-semibold text-ink">
        {title}
      </h2>
      <p className="mb-3 font-medium text-ink">{gives}</p>
      {children}
    </section>
  )
}
