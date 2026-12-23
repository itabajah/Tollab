import { useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { useCourses, useSemester } from '@/hooks/useSemester'
import { useNow } from '@/hooks/useNow'
import { isExamSeason } from '@/domain/examMode'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useRoute } from '@/hooks/useRoute'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { SemesterMenu } from '@/features/semesters/SemesterMenu'
import { CloudHeaderStatus } from '@/features/sync/CloudStatus'
import {
  CoursesIcon,
  ExamsIcon,
  GearIcon,
  ImportIcon,
  PlusIcon,
  SemesterIcon,
  TodayIcon,
  WeekIcon,
} from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { ThemeButton } from './ThemeButton'
import { courseColors } from '@/lib/courseColor'
import { courseHref, routeHref, type Place } from '@/lib/route'

interface PlaceLink {
  place: Place
  label: string
  Icon: ComponentType<{ size?: number; strokeWidth?: number }>
}

const EXAMS: PlaceLink = { place: 'exams', label: 'Exams', Icon: ExamsIcon }
const PLACES: readonly PlaceLink[] = [
  { place: 'today', label: 'Today', Icon: TodayIcon },
  { place: 'week', label: 'Week', Icon: WeekIcon },
  { place: 'semester', label: 'Semester', Icon: SemesterIcon },
  EXAMS,
  { place: 'courses', label: 'Courses', Icon: CoursesIcon },
]

/** Tabs along the bottom on a phone, a sidebar that also lists the courses from 1024px. */
export function AppShell({ children }: { children: ReactNode }) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const semester = useSemester()
  const route = useRoute()
  const mainRef = useRef<HTMLElement>(null)
  const address = routeHref(route)
  const previous = useRef(address)

  // A new screen starts at its top, and keyboard and screen reader users start in it.
  useEffect(() => {
    if (previous.current === address) return
    previous.current = address
    window.scrollTo?.(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }, [address])

  const main = (
    <main ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 outline-none">
      {children}
    </main>
  )
  // Without a semester there is nowhere to go yet. `main` keeps its place among the
  // children, so that a screen isn't started over when the rest around it changes.
  return (
    <div
      className={cn(
        'flex min-h-screen',
        !wide && 'flex-col',
        !wide && semester && 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]',
      )}
    >
      {wide && semester ? <Sidebar /> : null}
      {main}
      {!wide && semester ? <TabBar /> : null}
    </div>
  )
}

/** On a course page, "add" means adding to that course. */
function useAddHomework() {
  const route = useRoute()
  const { openAddHomework } = useAppDialogs()
  return () => openAddHomework(route.screen === 'course' ? route.courseId : undefined)
}

/**
 * The map and the exams share a tab on a phone, with a switch on both screens.
 * In the exam season the tab leads to the exams.
 */
function useTabs(screen: string): PlaceLink[] {
  const semester = useSemester()
  const now = useNow()
  const exams =
    screen === 'exams' ||
    (screen !== 'semester' && semester !== undefined && isExamSeason(semester, now))
  return PLACES.filter(({ place }) => place !== (exams ? 'semester' : 'exams'))
}

function TabBar() {
  const route = useRoute()
  const tabs = useTabs(route.screen)
  const add = useAddHomework()
  const active = route.screen === 'course' || route.screen === 'import' ? 'courses' : route.screen
  const tab = ({ place, label, Icon }: PlaceLink) => (
    <a
      key={place}
      href={routeHref({ screen: place })}
      aria-current={place === active ? 'page' : undefined}
      className={cn(
        'flex min-h-[3.125rem] flex-col items-center justify-center gap-0.5 rounded-control text-[min(0.75rem,4vw)]',
        place === active ? 'font-semibold text-ink' : 'text-ink-muted',
      )}
    >
      <Icon size={23} strokeWidth={place === active ? 2.3 : 1.7} />
      {label}
    </a>
  )
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col items-center border-t border-line bg-surface px-1 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      {tabs.slice(0, 2).map(tab)}
      <button
        type="button"
        aria-label="Add homework"
        onClick={add}
        className="flex size-[min(3.25rem,17vw)] items-center justify-center justify-self-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover"
      >
        <PlusIcon width={25} height={25} strokeWidth={2.2} />
      </button>
      {tabs.slice(2).map(tab)}
    </nav>
  )
}

const sideLink =
  'flex min-h-10 items-center gap-2.5 rounded-control px-3 text-body text-ink transition-colors hover:bg-line/70 aria-[current=page]:bg-line aria-[current=page]:font-semibold'

function Sidebar() {
  const route = useRoute()
  const courses = useCourses()
  const { openSettings } = useAppDialogs()
  const add = useAddHomework()
  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col gap-1 overflow-y-auto bg-inset px-3 py-5">
      <a
        href={routeHref({ screen: 'today' })}
        className="mb-3 w-fit rounded-control px-3 font-logo text-3xl text-ink"
      >
        Tollab
      </a>
      <button
        type="button"
        onClick={add}
        className="mb-2 flex min-h-11 items-center gap-2.5 rounded-control bg-accent px-3 text-body font-medium text-on-accent transition-colors hover:bg-accent-hover"
      >
        <PlusIcon width={20} height={20} strokeWidth={2.2} />
        Add homework
      </button>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {PLACES.map(({ place, label, Icon }) => (
          <a
            key={place}
            href={routeHref({ screen: place })}
            aria-current={route.screen === place ? 'page' : undefined}
            className={sideLink}
          >
            <Icon size={20} />
            {label}
          </a>
        ))}
      </nav>
      {courses.length > 0 ? (
        <nav aria-label="Courses" className="mt-4 flex flex-col gap-0.5">
          {courses.map((course) => (
            <a
              key={course.id}
              href={courseHref(course.id)}
              aria-current={
                route.screen === 'course' && route.courseId === course.id ? 'page' : undefined
              }
              className={cn(sideLink, 'py-1.5 text-sm leading-snug')}
            >
              <span
                aria-hidden="true"
                {...courseColors(course.color)}
                className="course-colors size-2.5 shrink-0 rounded-full bg-course"
              />
              <span className="min-w-0">
                <bdi>{course.name}</bdi>
              </span>
            </a>
          ))}
        </nav>
      ) : null}
      <div className="mt-auto flex flex-col gap-0.5 pt-4">
        <SemesterMenu className="justify-between hover:bg-line/70" />
        <a
          href={routeHref({ screen: 'import' })}
          aria-current={route.screen === 'import' ? 'page' : undefined}
          className={sideLink}
        >
          <ImportIcon size={18} />
          Import
        </a>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openSettings()}
            className={cn(sideLink, 'min-w-0 flex-1')}
          >
            <GearIcon />
            <span className="flex-1 text-start">Settings</span>
            <CloudHeaderStatus />
          </button>
          <ThemeButton className="text-ink hover:bg-line/70" />
        </div>
      </div>
    </aside>
  )
}
