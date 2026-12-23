/** A link typed without its scheme: a dotted host, then an optional port and path. */
const BARE_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i

/**
 * Returns `url` when it is an http(s) link, else `undefined`. A link typed without
 * a scheme (`moodle.technion.ac.il/course`) gets `https://`, as browsers do.
 *
 * User-entered link fields (recording video/slide URLs, homework links) accept
 * any string, and React renders a `javascript:` href verbatim — clicking it then
 * executes in the app origin with access to localStorage / the Firebase session.
 * Gate every user-provided anchor through this so only real web links stay
 * clickable; anything else renders as inert text.
 */
export function safeHref(url: string): string | undefined {
  const link = url.trim()
  const href = BARE_HOST.test(link) ? `https://${link}` : link
  try {
    const { protocol } = new URL(href)
    return protocol === 'http:' || protocol === 'https:' ? href : undefined
  } catch {
    return undefined
  }
}
