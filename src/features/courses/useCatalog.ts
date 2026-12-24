import { useEffect, useRef, useState } from 'react'
import type { Semester } from '@/domain/model'
import { catalogTermOf, type Catalog } from '@/services/importers/catalog'
import type { CatalogSource, SemesterCalendar } from '@/services/importers/catalogSource'

export type CatalogState =
  | { state: 'loading' }
  | { state: 'ready'; entries: Catalog }
  /** No file for this semester, no connection, or a semester name that says no season and year. */
  | { state: 'missing' }

/** The course list of a semester. It is large, so it loads only where it is searched. */
export function useCatalog(
  semester: Semester | undefined,
): CatalogState & { loadDates: () => Promise<SemesterCalendar | null> } {
  const term = semester ? catalogTermOf(semester) : null
  const [year, code] = [term?.year, term?.semester]
  const source = useRef<CatalogSource | null>(null)
  const [loaded, setLoaded] = useState<CatalogState>({ state: 'loading' })

  useEffect(() => {
    if (year === undefined || code === undefined) return
    let open = true
    const load = async (): Promise<CatalogState> => {
      const { createCatalogSource } = await import('@/services/importers/catalogSource')
      source.current = createCatalogSource()
      const entries = await source.current.term({ year, semester: code })
      return entries.size > 0 ? { state: 'ready', entries } : { state: 'missing' }
    }
    load()
      .catch((): CatalogState => ({ state: 'missing' }))
      .then((next) => {
        if (open) setLoaded(next)
      })
    return () => {
      open = false
    }
  }, [year, code])

  return {
    ...(term ? loaded : { state: 'missing' }),
    loadDates: async () => (term ? ((await source.current?.semesterDates(term)) ?? null) : null),
  }
}
