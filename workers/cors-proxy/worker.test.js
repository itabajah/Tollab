import worker from './worker.js'

const SITE = 'https://tollab.co.il'
const TARGET = 'https://www.cheesefork.cf/schedule.ics'

const request = (origin, method = 'GET') =>
  new Request(`https://proxy.test/?url=${encodeURIComponent(TARGET)}`, {
    method,
    headers: origin ? { Origin: origin } : {},
  })

/** Replaces the network with one that answers every request the same way. */
const stubFetch = () => {
  const upstream = new Response('BEGIN:VCALENDAR', { status: 200 })
  Object.defineProperty(upstream, 'url', { value: TARGET })
  const fetchMock = vi.fn(async () => upstream)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('CORS proxy worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches an allowed host for the site', async () => {
    stubFetch()
    const response = await worker.fetch(request(SITE))
    expect(response.status).toBe(200)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
    expect(await response.text()).toBe('BEGIN:VCALENDAR')
  })

  it.each([
    ['another site', 'https://example.com', 'GET'],
    ['another site asking first', 'https://example.com', 'OPTIONS'],
    ['a script that sends no origin', null, 'GET'],
  ])('refuses %s without fetching anything', async (_who, origin, method) => {
    const fetchMock = stubFetch()
    const response = await worker.fetch(request(origin, method))
    expect(response.status).toBe(403)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
