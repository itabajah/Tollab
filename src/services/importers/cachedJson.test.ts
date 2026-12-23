import { fetchCachedJson } from './cachedJson'

const URL = 'https://example.test/data.json'
const HOUR = 60 * 60 * 1000

/** The part of the browser's Cache API that is used, in memory. */
function stubCaches({ full = false } = {}) {
  const stored = new Map<string, Response>()
  const cache = {
    match: async (url: string) => stored.get(url)?.clone(),
    put: async (url: string, response: Response) => {
      if (full) throw new DOMException('full', 'QuotaExceededError')
      stored.set(url, response)
    },
  }
  vi.stubGlobal('caches', { open: async () => cache })
  return stored
}

const serve = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }))

afterEach(() => vi.unstubAllGlobals())

describe('fetchCachedJson', () => {
  it('downloads again only after a few hours', async () => {
    stubCaches()
    const fetchImpl = serve('[1]')
    expect(await fetchCachedJson(URL, fetchImpl, () => 0)).toEqual([1])
    expect(await fetchCachedJson(URL, fetchImpl, () => 5 * HOUR)).toEqual([1])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(await fetchCachedJson(URL, serve('[2]'), () => 7 * HOUR)).toEqual([2])
  })

  it('uses an old copy when the download fails', async () => {
    stubCaches()
    await fetchCachedJson(URL, serve('[1]'), () => 0)
    const later = () => 48 * HOUR
    const offline = vi.fn(async () => Promise.reject(new TypeError('offline')))
    expect(await fetchCachedJson(URL, offline, later)).toEqual([1])
    expect(await fetchCachedJson(URL, serve('', 500), later)).toEqual([1])
    expect(await fetchCachedJson(URL, serve('<html>'), later)).toEqual([1])
  })

  it('replaces a damaged copy', async () => {
    const stored = stubCaches()
    stored.set(URL, new Response('{', { headers: { 'x-tollab-saved-at': '0' } }))
    expect(await fetchCachedJson(URL, serve('[2]'), () => 1)).toEqual([2])
  })

  it('works on a full disk and without a cache', async () => {
    stubCaches({ full: true })
    expect(await fetchCachedJson(URL, serve('[1]'))).toEqual([1])
    vi.stubGlobal('caches', { open: async () => Promise.reject(new Error('denied')) })
    expect(await fetchCachedJson(URL, serve('[1]'))).toEqual([1])
    vi.stubGlobal('caches', undefined)
    expect(await fetchCachedJson(URL, serve('[1]'))).toEqual([1])
    expect(await fetchCachedJson(URL, serve('', 404))).toBeNull()
  })
})
