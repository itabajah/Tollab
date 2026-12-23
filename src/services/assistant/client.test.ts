import { createAssistantClient, type AssistantProblem } from './client'

const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`
const token = (text: string, kind = 'content') =>
  event('token', { stage: 'llm_round', status: 'token', data: { text, kind } })

/** A stream cut in small pieces, also within a letter. */
const stream = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
      controller.close()
    },
  })
}
const answer = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(stream(event('result', body)), { status }))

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
    expect(url).toBe('https://a.test/x/run/stream')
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

  it('passes on the answer as it is written, without what the model thinks', async () => {
    const body =
      token('hmm', 'reasoning') +
      token('{"reply":"של') +
      token('ום"}') +
      event('result', { status: 'completed', output: { reply: 'שלום' } })
    const client = createAssistantClient({
      url: '/a',
      fetch: async () => new Response(stream(body)),
    })
    const seen: string[] = []
    const output = await client.ask(question, (text) => seen.push(text))
    expect(seen).toEqual(['{"reply":"של', '{"reply":"שלום"}'])
    expect(output).toEqual({ reply: 'שלום' })
  })

  it('gets the agent ready, and never fails at that', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.reject(new TypeError('x')))
    const url = 'https://a.test/agents/x'
    await createAssistantClient({ url, token: async () => 'tok', fetch }).wake()
    expect(fetch.mock.calls[0]![0]).toBe('https://a.test/agents')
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
    ['an answer that is not events', async () => new Response('<html>'), 'failed'],
    ['a broken event', async () => new Response('event: result\ndata: {x\n\n'), 'failed'],
    ['a stream that stops', async () => new Response(stream(token('{"re'))), 'failed'],
    ['a fault on the way', async () => new Response(stream(event('error', {}))), 'failed'],
  ])('names the problem of %s', async (_, fetch, problem) => {
    const client = createAssistantClient({ url: '/a', fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem })
  })
})
