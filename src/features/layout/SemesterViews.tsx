import { useRoute } from '@/hooks/useRoute'
import { routeHref } from '@/lib/route'

const VIEWS = [
  { place: 'semester', label: 'Weeks' },
  { place: 'exams', label: 'Exam roadmap' },
] as const

/** Switches between the two screens that share a tab on a phone. */
export function SemesterViews() {
  const { screen } = useRoute()
  return (
    <nav
      aria-label="Semester views"
      className="mt-3 grid grid-cols-2 gap-1 rounded-control bg-inset p-1"
    >
      {VIEWS.map(({ place, label }) => (
        <a
          key={place}
          href={routeHref({ screen: place })}
          aria-current={place === screen ? 'page' : undefined}
          className="flex min-h-10 items-center justify-center rounded-xs text-[15px] font-medium text-ink-muted aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-xs"
        >
          {label}
        </a>
      ))}
    </nav>
  )
}
