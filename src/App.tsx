import { useEffect, useState } from 'react'
import { resolveExamViewMode } from '@/domain/examMode'
import { useAppState } from '@/hooks/session'
import { useNow } from '@/hooks/useNow'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { AppShell } from '@/features/layout/AppShell'
import { Header } from '@/features/layout/Header'
import { RadarCard } from '@/features/radar/RadarCard'
import { SemesterControls, AddSemesterDialog } from '@/features/semesters/SemesterControls'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { CourseList } from '@/features/courses/CourseList'
import { WeekCalendar } from '@/features/calendar/WeekCalendar'
import { HomeworkList } from '@/features/homework/HomeworkList'
import { ExamRoadmap } from '@/features/exam-mode/ExamRoadmap'
import { ViewToggle } from '@/features/exam-mode/ViewToggle'
import { Button } from '@/components/ui/Button'

function NoSemesterYet() {
  const [addOpen, setAddOpen] = useState(false)
  const [fetchOpen, setFetchOpen] = useState(false)
  return (
    <div className="rounded-card border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-inset text-ink-faint">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </div>
      <h2 className="text-lg font-medium text-ink">No semester yet</h2>
      <p className="mx-auto mt-1.5 max-w-xs text-sm text-ink-muted">
        Start from scratch, or pull your whole schedule straight from Cheesefork.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          Create your first semester
        </Button>
        <Button variant="secondary" onClick={() => setFetchOpen(true)}>
          Import from Cheesefork
        </Button>
      </div>
      <AddSemesterDialog open={addOpen} onOpenChange={setAddOpen} />
      <SettingsDialog open={fetchOpen} onOpenChange={setFetchOpen} initialTab="fetch" />
    </div>
  )
}

// LeftPane's heavy child — the course list — does not read the clock, so it does
// not re-render on the minute tick; only the RadarCard and the (dormant)
// Add-Semester date picker, both `useNow` consumers, do.
function LeftPane() {
  const hasSemester = useAppState((s) => s.currentSemesterId !== null)

  return (
    // On desktop the pane fills its height and only the course list scrolls, so
    // the header/radar/semester controls stay put no matter how many courses
    // there are. On mobile (stacked) it's normal flow and the page scrolls.
    <div className="flex flex-col gap-6 lg:h-full">
      <Header />
      <RadarCard />
      <SemesterControls />
      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-4 lg:[scrollbar-gutter:stable]">
        {hasSemester ? <CourseList /> : <NoSemesterYet />}
      </div>
    </div>
  )
}

function RightPane() {
  const now = useNow()
  const semester = useAppState((s) =>
    s.data.semesters.find((sem) => sem.id === s.currentSemesterId),
  )

  if (!semester) return null

  const view = resolveExamViewMode(semester, now)

  return (
    // Mirrors LeftPane: on desktop the pane fills its height and only the content
    // below the view switch scrolls. On mobile (stacked, one page-long scroll) the
    // switch sticks to the top of the viewport while this column is in view, so it
    // is reachable from anywhere in the schedule/exams content either way.
    <div className="flex flex-col lg:h-full">
      <div className="sticky top-0 z-20 flex justify-end bg-surface pt-2 pb-3 lg:static lg:pt-0 lg:pb-4">
        <ViewToggle />
      </div>
      <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-16 scrollbar-hidden">
        {view === 'exam' ? (
          <ExamRoadmap />
        ) : (
          <>
            <WeekCalendar />
            <section id="homework-list" className="scroll-mt-16">
              <h3 className="mb-2 text-[13px] font-semibold tracking-[0.5px] text-ink-faint uppercase">
                Homework
              </h3>
              <HomeworkList />
            </section>
            <ScrollToHomeworkButton />
          </>
        )}
      </div>
    </div>
  )
}

/**
 * A floating shortcut (mobile only, where the panes stack into one long column)
 * that jumps to the homework list — otherwise it can sit far below the calendar.
 * It floats on the left, because the view switch passes by on the right, and
 * leaves once the list is on screen, so it never covers the checkboxes there.
 */
function ScrollToHomeworkButton() {
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const [listOnScreen, setListOnScreen] = useState(false)
  useEffect(() => {
    const list = document.getElementById('homework-list')
    if (!list || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) =>
      setListOnScreen(entries.at(-1)?.isIntersecting ?? false),
    )
    observer.observe(list)
    return () => observer.disconnect()
  }, [])
  if (!isMobile || listOnScreen) return null
  return (
    <button
      type="button"
      aria-label="Scroll to homework"
      onClick={() =>
        document.getElementById('homework-list')?.scrollIntoView({ behavior: 'smooth' })
      }
      className="fixed bottom-4 left-4 z-30 inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-4 py-2 text-xs font-medium text-ink shadow-md transition-[box-shadow,transform] duration-150 hover:shadow-lg active:scale-95"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12l7 7 7-7" />
      </svg>
      Homework
    </button>
  )
}

export default function App() {
  return <AppShell left={<LeftPane />} right={<RightPane />} />
}
