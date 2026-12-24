const CACHE_NAME = 'tollab-technion-data'
/** The Technion data changes at most a few times a day. */
const FRESH_MS = 6 * 60 * 60 * 1000
const SAVED_AT = 'x-tollab-saved-at'

async function openCache(): Promise<Cache | null> {
  try {
    // Missing on plain http pages and in private windows of some browsers.
    return typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME)
  } catch {
    return null
  }
}

const savedAt = (response: Response) => Number(response.headers.get(SAVED_AT))

/**
 * Downloads JSON, keeping a copy on this device for a few hours. When the
 * download fails, an older copy is better than nothing. Null when there is none.
 */
export async function fetchCachedJson(
  url: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<unknown> {
  const cache = await openCache()
  const copy = await cache?.match(url).catch(() => undefined)
  try {
    if (copy && now() - savedAt(copy) < FRESH_MS) return await copy.clone().json()
  } catch {
    // A damaged copy is replaced below.
  }
  try {
    const response = await fetchImpl(url)
    if (response.ok) {
      const body = await response.text()
      const json: unknown = JSON.parse(body)
      const headers = { [SAVED_AT]: String(now()) }
      // A full disk only costs the copy.
      await cache?.put(url, new Response(body, { headers })).catch(() => undefined)
      return json
    }
  } catch {
    // Offline, or not JSON.
  }
  return copy ? copy.json().catch(() => null) : null
}
