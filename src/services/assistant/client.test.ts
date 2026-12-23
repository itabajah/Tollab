import { createAssistantClient, type AssistantProblem } from './client'

const answer = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }))

const question = { prompt: 'Hi', context: 'SEMESTER' }

describe('createAssistantClient', () => {
  it('sends the question with the student’s sign-in and returns the output', async () => {
    const fetch = answer({ status: 'completed', output: { reply: 'Hello' } })
    const client = createAssistantClient({
      url: 'https://a.test/x',
      token: async () => 'tok',
      fetch,
    })
    const images = [{ mimeType: 'image/jpeg', data: 'AAAA' }]
    await expect(client.ask({ ...question, images })).resolves.toEqual({ reply: 'Hello' })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('https://a.test/x/run')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Kotama-Auth': 'bearer' })
    expect(JSON.parse(init?.body as string)).toMatchObject({
      user_prompt: 'Hi',
      user_context: 'SEMESTER',
      files_input: [{ type: 'image', mime_type: 'image/jpeg', data: 'AAAA' }],
    })
  })

  it('sends no sign-in to the site’s own server', async () => {
    const fetch = answer({ status: 'completed', output: 'x' })
    await createAssistantClient({ url: '/__assistant', fetch }).ask(question)
    expect(fetch.mock.calls[0]![1]?.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('asks nothing when no one is signed in', async () => {
    const fetch = answer({})
    const client = createAssistantClient({ url: 'https://a.test', token: async () => null, fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem: 'signIn' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each<[string, typeof fetch, AssistantProblem]>([
    ['no connection', () => Promise.reject(new TypeError('x')), 'offline'],
    ['a timeout', () => Promise.reject(new DOMException('x', 'TimeoutError')), 'failed'],
    ['a refused sign-in', answer({}, 401), 'signIn'],
    ['too many questions', answer({}, 429), 'busy'],
    ['a server fault', answer({}, 500), 'failed'],
    ['a run that failed', answer({ status: 'error' }), 'failed'],
    ['an answer that is not JSON', async () => new Response('<html>'), 'failed'],
  ])('names the problem of %s', async (_, fetch, problem) => {
    const client = createAssistantClient({ url: '/a', fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem })
  })
})
