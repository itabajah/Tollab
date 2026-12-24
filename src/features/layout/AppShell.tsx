import { useStore } from 'zustand'
import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { useCourses, useSemester } from '@/hooks/useSemester'
import { useNow } from '@/hooks/useNow'
import { isExamSeason } from '@/domain/examMode'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useRoute } from '@/hooks/useRoute'
import { useSession, useStyle } from '@/hooks/session'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { AskPanel } from '@/features/assistant/AskPanel'
import { SemesterMenu } from '@/features/semesters/SemesterMenu'
import { CloudHeaderStatus } from '@/features/sync/CloudStatus'
import {
  AssistantIcon,
  CoursesIcon,
  ExamsIcon,
  GearIcon,
  ImportIcon,
  PlusIcon,
  SemesterIcon,
  SideMenuIcon,
  TodayIcon,
  WeekIcon,
} from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { useMenuTip } from './MenuTip'
import { ThemeButton } from './ThemeButton'
import { courseColors } from '@/lib/courseColor'
import { courseHref, routeHref, type Place } from '@/lib/route'
import { shortName } from '@/lib/shortName'

interface PlaceLink {
  place: Place
  Icon: ComponentType<{ size?: number; strokeWidth?: number }>
}

const EXAMS: PlaceLink = { place: 'exams', Icon: ExamsIcon }
const PLACES: readonly PlaceLink[] = [
  { place: 'today', Icon: TodayIcon },
  { place: 'week', Icon: WeekIcon },
  { place: 'semester', Icon: SemesterIcon },
  EXAMS,
  { place: 'courses', Icon: CoursesIcon },
]
const ASSISTANT: PlaceLink = { place: 'assistant', Icon: AssistantIcon }

/** Tabs along the bottom on a phone, a sidebar that also lists the courses from 1024px. */
export function AppShell({ children }: { children: ReactNode }) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const semester = useSemester()
  const route = useRoute()
  const assistantOn = useAssistantState((state) => state.on)
  // The chat also has a screen of its own.
  const canAsk = assistantOn && semester !== undefined && route.screen !== 'assistant'
  const mainRef = useRef<HTMLElement>(null)
  const address = routeHref(route)
  const previous = useRef(address)

  // A new screen starts at its top, and keyboard and screen reader users start in it.
  // In a layout effect, so that a link to one exam or homework can scroll to it after.
  useLayoutEffect(() => {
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
        // Room for the tabs, and for the button above them.
        !wide &&
          semester &&
          (canAsk
            ? 'pb-[calc(8rem+env(safe-area-inset-bottom))]'
            : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]'),
        wide && canAsk && 'pb-10',
      )}
    >
      {wide && semester ? <Sidebar /> : null}
      {main}
      {!wide && semester ? <TabBar /> : null}
      {canAsk ? <AskPanel /> : null}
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
  const active = ['course', 'import', 'statistics'].includes(route.screen)
    ? 'courses'
    : route.screen === 'assistant'
      ? 'today'
      : route.screen
  const tab = ({ place, Icon }: PlaceLink) => (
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
      {t.menu[place]}
    </a>
  )
  return (
    <nav
      aria-label={t.menu.main}
      className="tab-bar fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col items-center border-t border-line bg-surface px-1 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      {tabs.slice(0, 2).map(tab)}
      <button
        type="button"
        aria-label={t.menu.addHomework}
        onClick={add}
        className="flex size-[min(3.25rem,17vw)] items-center justify-center justify-self-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover"
      >
        <PlusIcon width={25} height={25} strokeWidth={2.2} />
      </button>
      {tabs.slice(2).map(tab)}
    </nav>
  )
}

function UnreadDot({ small }: { small: boolean }) {
  return (
    <span className={small ? 'absolute end-2 top-2' : 'ms-auto'}>
      <span aria-hidden="true" className="block size-2 rounded-full bg-focus" />
      <span className="sr-only">{t.assistant.suggestions}</span>
    </span>
  )
}

const sideLink =
  'flex min-h-10 items-center gap-2.5 rounded-control px-3 text-body text-ink transition-colors hover:bg-line/70 aria-[current=page]:bg-line aria-[current=page]:font-semibold [&>svg]:shrink-0'

/** Shrunk, it is a strip of icons that keeps every link; the names show beside them. */
function Sidebar() {
  const route = useRoute()
  const courses = useCourses()
  const { openSettings } = useAppDialogs()
  const add = useAddHomework()
  const places = useAssistant() ? [...PLACES, ASSISTANT] : PLACES
  const unread = useAssistantState((state) => state.on && state.unread)
  const { small: chosen, setSmall } = useStore(useSession().sideMenu)
  const tiles = useStyle() === 'tiles'
  // Tiles start with the strip, which has room there for the names of the screens.
  const small = chosen ?? tiles
  const named = small && tiles
  const { handlers, label: tipLabel } = useMenuTip(small)
  const tip = (text: string) => (small ? { 'data-tip': text } : {})
  const link = cn(sideLink, small && 'justify-center !px-0')
  const text = small ? 'sr-only' : undefined
  const screenLink = cn(link, named && 'min-h-14 flex-col !gap-0.5 text-center text-xs')
  const screenText = small && !named ? 'sr-only' : undefined
  const screenTip = (name: string) => (named ? {} : tip(name))
  const toggleName = small ? t.menu.expand : t.menu.minimize
  return (
    <aside
      {...handlers}
      className={cn(
        'side-menu sticky top-0 flex h-screen shrink-0 flex-col gap-1 overflow-y-auto bg-inset py-5',
        named ? 'scrollbar-hidden w-24 px-2' : small ? 'scrollbar-hidden w-17 px-3' : 'w-64 px-3',
      )}
    >
      <div className={cn('mb-3 flex items-center', named ? 'flex-col' : 'justify-between')}>
        {small && !named ? null : (
          <a
            href={routeHref({ screen: 'today' })}
            className={cn(
              'w-fit rounded-control font-logo text-ink',
              named ? 'text-2xl' : 'px-3 text-3xl',
            )}
          >
            Tollab
          </a>
        )}
        <button
          type="button"
          aria-label={toggleName}
          title={small ? undefined : toggleName}
          {...tip(toggleName)}
          onClick={() => setSmall(!small)}
          className="flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-line/70 hover:text-ink"
        >
          <SideMenuIcon size={21} />
        </button>
      </div>
      <button
        type="button"
        onClick={add}
        {...tip(t.menu.addHomework)}
        className={cn(
          'add-homework mb-2 flex min-h-11 shrink-0 items-center gap-2.5 rounded-control bg-accent text-body font-medium text-on-accent transition-colors hover:bg-accent-hover',
          small ? 'justify-center' : 'px-3',
        )}
      >
        <PlusIcon width={20} height={20} strokeWidth={2.2} />
        <span className={text}>{t.menu.addHomework}</span>
      </button>
      <nav aria-label={t.menu.main} className="flex flex-col gap-0.5">
        {places.map(({ place, Icon }) => (
          <a
            key={place}
            href={routeHref({ screen: place })}
            aria-current={
              route.screen === place || (place === 'courses' && route.screen === 'statistics')
                ? 'page'
                : undefined
            }
            {...screenTip(t.menu[place])}
            className={cn(screenLink, 'relative')}
          >
            <Icon size={20} />
            <span className={screenText}>{t.menu[place]}</span>
            {place === 'assistant' && unread ? <UnreadDot small={small} /> : null}
          </a>
        ))}
      </nav>
      {courses.length > 0 ? (
        <nav aria-label={t.menu.courses} className="mt-4 flex flex-col gap-0.5">
          {courses.map((course) => (
            <a
              key={course.id}
              href={courseHref(course.id)}
              aria-current={
                route.screen === 'course' && route.courseId === course.id ? 'page' : undefined
              }
              {...tip(course.name)}
              className={cn(link, small ? 'py-1' : 'py-1.5 text-sm leading-snug')}
            >
              <span
                aria-hidden="true"
                {...courseColors(course.color)}
                className={cn(
                  'course-colors shrink-0',
                  small
                    ? 'flex size-8 items-center justify-center rounded-[8px] bg-course-tint text-note font-semibold text-course-deep'
                    : 'size-2.5 rounded-full bg-course',
                )}
              >
                {small ? <bdi>{shortName(course.name)}</bdi> : null}
              </span>
              <span className={small ? 'sr-only' : 'min-w-0'}>
                <bdi>{course.name}</bdi>
              </span>
            </a>
          ))}
        </nav>
      ) : null}
      <div className="mt-auto flex flex-col gap-0.5 pt-4">
        <SemesterMenu
          small={small}
          className={cn('hover:bg-line/70', small ? 'justify-center !px-0' : 'justify-between')}
        />
        <a
          href={routeHref({ screen: 'import' })}
          aria-current={route.screen === 'import' ? 'page' : undefined}
          {...tip(t.common.import)}
          className={link}
        >
          <ImportIcon size={small ? 20 : 18} />
          <span className={text}>{t.common.import}</span>
        </a>
        <div className={cn('flex gap-1', small ? 'flex-col items-center' : 'items-center')}>
          <button
            type="button"
            onClick={() => openSettings()}
            {...tip(t.common.settings)}
            className={cn(link, 'relative min-w-0', small ? 'w-full' : 'flex-1')}
          >
            <GearIcon {...(small ? { width: 20, height: 20 } : {})} />
            <span className={small ? undefined : 'flex min-w-0 flex-col items-start text-start'}>
              <span className={small ? 'sr-only' : undefined}>{t.common.settings}</span>
              <span className={cn('flex', small && 'absolute end-1.5 top-1.5')}>
                <CloudHeaderStatus small={small} />
              </span>
            </span>
          </button>
          <ThemeButton className="text-ink hover:bg-line/70" />
        </div>
      </div>
      {tipLabel}
    </aside>
  )
}
