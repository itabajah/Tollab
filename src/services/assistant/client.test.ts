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
  it('sends the gate the question as a form, with the student’s sign-in', async () => {
    const fetch = answer({ status: 'completed', output: { reply: 'Hello' } })
    const client = createAssistantClient({
      url: 'https://gate.test',
      pass: async () => 'tok',
      fetch,
    })
    const images = [{ mimeType: 'image/jpeg', data: 'AAAA' }]
    await expect(client.ask({ ...question, images })).resolves.toEqual({ reply: 'Hello' })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('https://gate.test/ask')
    expect(init?.headers).toEqual({ Authorization: 'Bearer tok' })
    const form = init?.body as FormData
    expect([form.get('prompt'), form.get('context')]).toEqual(['Hi', 'SEMESTER'])
    const [page, ...more] = form.getAll('file') as File[]
    expect(more).toEqual([])
    expect(page).toMatchObject({ type: 'image/jpeg', size: 3 })
  })

  it('asks the site’s own server as Kotama wants it, without a sign-in', async () => {
    const fetch = answer({ status: 'completed', output: 'x' })
    const images = [{ mimeType: 'image/jpeg', data: 'AAAA' }]
    await createAssistantClient({ url: '/agents/x', fetch }).ask({ ...question, images })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('/agents/x/run/stream')
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(init?.body as string)).toMatchObject({
      user_prompt: 'Hi',
      user_context: 'SEMESTER',
      files_input: [{ type: 'image', mime_type: 'image/jpeg', data: 'AAAA' }],
    })
  })

  it('tells how many messages are left', async () => {
    const onLeft = vi.fn()
    const body = event('result', { status: 'completed', output: 'x' })
    const headers = { 'X-Messages-Left': '4' }
    const fetch = async () => new Response(body, { headers })
    await createAssistantClient({ url: '/a', fetch, onLeft }).ask(question)
    expect(onLeft).toHaveBeenCalledWith(4)
  })

  it.each([
    ['the gate', 503, '{"error":"resting","seconds":60}', 60_000],
    [
      'the agent itself',
      400,
      '{"code":"CONFIG_ERROR","message":"Failed to build 1 agent(s): x: Vault JWT has expired."}',
      21 * 60_000,
    ],
  ])('says for how long a stuck agent has to rest, told by %s', async (_, status, body, restMs) => {
    const client = createAssistantClient({
      url: '/a',
      fetch: async () => new Response(body, { status }),
    })
    await expect(client.ask(question)).rejects.toMatchObject({ problem: 'resting', restMs })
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

  describe('with another AI service behind the gate', () => {
    const chunk = (content: string | null, finish_reason: string | null = null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content, reasoning: 'hm' }, finish_reason }] })}\n\n`
    const usage = 'data: {"choices":[],"usage":{"total_tokens":9}}\n\ndata: [DONE]\n\n'
    const ask = (body: string, onText?: (text: string) => void) =>
      createAssistantClient({
        url: 'https://gate.test',
        pass: async () => 'tok',
        fetch: async () => new Response(stream(body)),
      }).ask(question, onText)

    it('reads its answer as it is written', async () => {
      const onText = vi.fn()
      const body = `: PROCESSING\n\n${chunk('')}${chunk(null)}${chunk('{"reply":')}${chunk('"שלום"}')}${chunk('', 'stop')}${usage}`
      await expect(ask(body, onText)).resolves.toBe('{"reply":"שלום"}')
      expect(onText.mock.calls).toEqual([['{"reply":'], ['{"reply":"שלום"}']])
    })

    it.each([
      ['is cut off', chunk('{"reply":') + chunk('', 'length') + usage],
      ['breaks off', chunk('{"reply":')],
      [
        'fails on the way',
        `${chunk('{"re')}data: {"error":{"code":502},"choices":[{"delta":{"content":""},"finish_reason":"error"}]}\n\n`,
      ],
      ['never comes', 'data: [DONE]\n\n'],
    ])('takes no answer that %s', async (_, body) => {
      await expect(ask(body)).rejects.toMatchObject({ problem: 'failed' })
    })
  })

  it('gets the agent ready, and never fails at that', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.reject(new TypeError('x')))
    await createAssistantClient({ url: '/agents/x', fetch }).wake()
    const gate = { url: 'https://gate.test', pass: async () => 'tok', fetch }
    await createAssistantClient(gate).wake()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/agents', 'https://gate.test/wake'])
    await createAssistantClient({ ...gate, pass: async () => null }).wake()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('shows a new pass once when the gate no longer takes the one it has', async () => {
    const pass = vi.fn(async (again?: boolean) => (again ? 'new' : 'old'))
    const fetch = vi.fn<typeof globalThis.fetch>(async (_, init) =>
      (init?.headers as Record<string, string>).Authorization === 'Bearer new'
        ? new Response(event('result', { status: 'completed', output: 'x' }))
        : new Response('{"error":"signIn"}', { status: 401 }),
    )
    const client = createAssistantClient({ url: 'https://gate.test', pass, fetch })
    await expect(client.ask(question)).resolves.toBe('x')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect((fetch.mock.calls[1]![1]?.body as FormData).get('prompt')).toBe('Hi')
  })

  it('gives up when the gate takes no pass at all', async () => {
    const fetch = vi.fn(async () => new Response('{"error":"signIn"}', { status: 401 }))
    const client = createAssistantClient({ url: 'https://g.test', pass: async () => 'p', fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem: 'failed' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['refuses it', new Error('PERMISSION_DENIED'), 'failed'],
    ['doesn’t answer', new DOMException('x', 'TimeoutError'), 'offline'],
  ])('sends nothing when the database %s', async (_, error, problem) => {
    const fetch = vi.fn()
    const pass = () => Promise.reject(error)
    const client = createAssistantClient({ url: 'https://g.test', pass, fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem })
    await client.wake()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks nothing when no one is signed in', async () => {
    const fetch = answer({})
    const client = createAssistantClient({ url: 'https://a.test', pass: async () => null, fetch })
    await expect(client.ask(question)).rejects.toMatchObject({ problem: 'signIn' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each<[string, typeof fetch, AssistantProblem]>([
    ['no connection', () => Promise.reject(new TypeError('x')), 'offline'],
    ['a timeout', () => Promise.reject(new DOMException('x', 'TimeoutError')), 'failed'],
    ['a refused sign-in', answer({}, 401), 'signIn'],
    ['too many questions', answer({}, 429), 'busy'],
    ['a used up day', async () => Response.json({ limit: 'student' }, { status: 429 }), 'limit'],
    ['a used up site', async () => Response.json({ limit: 'site' }, { status: 429 }), 'siteLimit'],
    ['a server fault', answer({}, 500), 'failed'],
    ['another fault', async () => new Response('no Vault', { status: 400 }), 'failed'],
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
