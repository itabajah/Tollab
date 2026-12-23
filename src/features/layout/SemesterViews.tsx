import { useRoute } from '@/hooks/useRoute'
import { t } from '@/lib/i18n'
import { routeHref } from '@/lib/route'

/** Switches between the two screens that share a tab on a phone. */
export function SemesterViews() {
  const { screen } = useRoute()
  const views = [
    { place: 'semester', label: t.menu.weeks },
    { place: 'exams', label: t.menu.examRoadmap },
  ] as const
  return (
    <nav
      aria-label={t.menu.semesterViews}
      className="mt-3 grid grid-cols-2 gap-1 rounded-control bg-inset p-1"
    >
      {views.map(({ place, label }) => (
        <a
          key={place}
          href={routeHref({ screen: place })}
          aria-current={place === screen ? 'page' : undefined}
          className="flex min-h-10 items-center justify-center rounded-xs text-body font-medium text-ink-muted aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-xs"
        >
          {label}
        </a>
      ))}
    </nav>
  )
}
