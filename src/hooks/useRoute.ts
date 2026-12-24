import { useMemo, useSyncExternalStore } from 'react'
import { parseRoute, routeHref, type Route } from '@/lib/route'

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/**
 * One listener for the whole app. With one for each component, the browser lets React
 * draw between them, and a page could be shown before the frame around it knew.
 */
function subscribe(onChange: () => void) {
  if (listeners.size === 0) window.addEventListener('hashchange', notify)
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) window.removeEventListener('hashchange', notify)
  }
}

/** The screen the address bar names; follows links and the back button. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return useMemo(() => parseRoute(hash), [hash])
}

export function navigate(route: Route): void {
  window.location.hash = routeHref(route)
}
