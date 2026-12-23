/**
 * Screen addresses. They live after the `#`, because the site is hosted as
 * static files and a real path would be a 404 on reload.
 */

/** What a course page scrolls to and briefly highlights. */
export type CourseFocus =
  { kind: 'homework'; id: string } | { kind: 'exam'; moed: 'A' | 'B' } | { kind: 'recordings' }

export type Place = 'today' | 'week' | 'semester' | 'courses'
export type Route =
  { screen: Place } | { screen: 'course'; courseId: string; focus?: CourseFocus | undefined }

const PLACES: readonly Place[] = ['today', 'week', 'semester', 'courses']

function parseFocus(kind: string | undefined, value: string | undefined): CourseFocus | undefined {
  if (kind === 'recordings') return { kind }
  if (kind === 'homework' && value) return { kind, id: value }
  if (kind === 'exam' && (value === 'A' || value === 'B')) return { kind, moed: value }
  return undefined
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/** Reads a location hash. Anything unknown is Today. */
export function parseRoute(hash: string): Route {
  const [screen, id, kind, value] = hash
    .replace(/^#?\/?/, '')
    .split('/')
    .map(decode)
  if (screen === 'course' && id) {
    return { screen, courseId: id, focus: parseFocus(kind, value) }
  }
  return { screen: PLACES.find((place) => place === screen) ?? 'today' }
}

export function routeHref(route: Route): string {
  if (route.screen !== 'course') return route.screen === 'today' ? '#/' : `#/${route.screen}`
  const base = `#/course/${encodeURIComponent(route.courseId)}`
  const { focus } = route
  if (!focus) return base
  if (focus.kind === 'recordings') return `${base}/recordings`
  return `${base}/${focus.kind}/${encodeURIComponent(focus.kind === 'exam' ? focus.moed : focus.id)}`
}

export const courseHref = (courseId: string, focus?: CourseFocus) =>
  routeHref({ screen: 'course', courseId, focus })
