import { readFileSync } from 'node:fs'
import { SYSTEM_PROMPT } from './prompt.js'
import worker, { MessageCount } from './worker.js'

const DATABASE = 'https://database.test'
const ORIGIN = 'https://tollab.co.il'
const AGENT = 'https://agent.test/api/v1/prod/agents/study_assistant'
/** Word for word what Kotama answered on 24 December 2026, but for the agent's id. */
const EXPIRED = JSON.stringify({
  error: 'AgentsFlowConfigError',
  code: 'CONFIG_ERROR',
  message:
    "Failed to build 1 agent(s): study_assistant: Vault unavailable while resolving model API key 'KOTAMA_MODELS_API_KEY' for agent 'x': Vault JWT has expired.",
})

const sha256 = async (text) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString(
    'base64url',
  )
const secretOf = (letter) => letter.repeat(43)

/** Tollab's database, as far as its rules let someone without a sign-in read it. */
function database() {
  const marks = new Map()
  return {
    marks,
    /** What the site does for a student who is signed in. */
    async open(student = 'student-1', secret = secretOf('s'), at = Date.now()) {
      marks.set(`${student}/${await sha256(secret)}`, at)
      return `${student}.${secret}`
    },
    answer: vi.fn(async (url) => {
      const at = marks.get(/\/tollab\/assistantPasses\/(.+)\.json$/.exec(url)?.[1])
      return at > Date.now() - 900_000
        ? Response.json({ at })
        : Response.json({ error: 'Permission denied' }, { status: 401 })
    }),
  }
}

/** The counters as Cloudflare keeps them: one per name, each handling one request at a time. */
function counts() {
  const all = new Map()
  const open = (name) => {
    const kept = new Map()
    const storage = {
      get: async (key) => kept.get(key),
      put: async (key, value) => void kept.set(key, value),
      setAlarm: async () => {},
      deleteAll: async () => kept.clear(),
    }
    const count = new MessageCount({ storage })
    let turn = Promise.resolve()
    return {
      count,
      fetch: (url, init) => (turn = turn.then(() => count.fetch(new Request(url, init)))),
    }
  }
  return {
    all,
    idFromName: (name) => name,
    get: (name) => all.get(name) ?? all.set(name, open(name)).get(name),
  }
}

function setup({ perStudent = '3', perSite = '5', settings = {} } = {}) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T10:00:00Z') })
  const agent = vi.fn(async () => new Response('event: result\ndata: {}\n\n'))
  const db = database()
  vi.stubGlobal('fetch', async (url, init) =>
    String(url).startsWith(`${DATABASE}/`) ? db.answer(url, init) : agent(url, init),
  )
  onTestFinished(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  const env = {
    AGENT_URL: AGENT,
    KOTAMA_KEY: 'secret-key',
    FIREBASE_DATABASE_URL: DATABASE,
    MESSAGES_PER_STUDENT: perStudent,
    MESSAGES_PER_SITE: perSite,
    COUNTS: counts(),
    ...settings,
  }
  const send = async (
    path,
    { pass, body, headers = {}, method = 'POST', origin = ORIGIN } = {},
  ) => {
    // As the browser sends it: the form as bytes, with their number.
    const form = body && new Response(body)
    const bytes = form && (await form.arrayBuffer())
    return worker.fetch(
      new Request(`https://gate.test${path}`, {
        method,
        body: bytes,
        headers: {
          Origin: origin,
          ...(pass === null ? {} : { Authorization: `Bearer ${pass ?? (await db.open())}` }),
          ...(form
            ? {
                'Content-Type': form.headers.get('Content-Type'),
                'Content-Length': String(bytes.byteLength),
              }
            : {}),
          ...headers,
        },
      }),
      env,
    )
  }
  const ask = (options = {}) => send('/ask', { body: question(), ...options })
  return { env, agent, db, send, ask }
}

function question({ prompt = 'Hi', context = 'SEMESTER', files = [] } = {}) {
  const form = new FormData()
  form.set('prompt', prompt)
  form.set('context', context)
  for (const bytes of files) form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'p.jpg')
  return form
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0])

describe('the assistant gate', () => {
  it('passes on the question with its own key, and not who asked', async () => {
    const { ask, agent } = setup()
    const response = await ask({ body: question({ files: [JPEG] }) })
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('event: result')
    expect(response.headers.get('X-Messages-Left')).toBe('2')
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    const [url, init] = agent.mock.calls[0]
    expect(url).toBe(`${AGENT}/run/stream`)
    expect(init.headers).toEqual({
      'X-API-Key': 'secret-key',
      'X-Kotama-Auth': 'api_key',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(init.body)).toEqual({
      user_prompt: 'Hi',
      user_context: 'SEMESTER',
      token_streaming: true,
      wall_clock_timeout: 90,
      files_input: [{ type: 'image', mime_type: 'image/jpeg', data: '/9j/4A==' }],
    })
  })

  it('looks the pass up by its hash, and passes neither it nor the student on', async () => {
    const logs = ['log', 'info', 'warn', 'error'].map((name) => vi.spyOn(console, name))
    const { ask, agent, db } = setup()
    const secret = secretOf('p')
    expect((await ask({ pass: await db.open('student-1', secret) })).status).toBe(200)
    const [url, init] = db.answer.mock.calls[0]
    expect(url).toBe(`${DATABASE}/tollab/assistantPasses/student-1/${await sha256(secret)}.json`)
    expect(init).toEqual({ redirect: 'manual', cache: 'no-store' })
    expect(JSON.stringify([url, init, agent.mock.calls])).not.toContain(secret)
    expect(JSON.stringify(agent.mock.calls)).not.toContain('student-1')
    for (const log of logs) expect(log).not.toHaveBeenCalled()
  })

  const s = secretOf('s')
  it.each([
    ['no pass', async () => null],
    ['something else', async () => 'x'],
    ['a sign-in token', async () => 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJzdHVkZW50LTEifQ.c2ln'],
    ['a secret nobody left a mark for', async () => `student-1.${secretOf('x')}`],
    ['someone else’s name', (db) => db.open().then(() => `student-2.${s}`)],
    [
      'the mark in place of the secret',
      (db) => db.open().then(async () => `student-1.${await sha256(s)}`),
    ],
    ['a way out of its place', async () => `../users/student-1.${s}`],
    ['an encoded way out', async () => `%2e%2e%2fusers.${s}`],
    ['a question in the address', async () => `student-1?x=.${s}`],
    ['a second line', async () => `student-1.${s}%0a`],
    ['an old one', (db) => db.open('student-1', s, Date.now() - 900_001)],
  ])('refuses %s', async (_, make) => {
    const { ask, send, agent, db } = setup()
    const pass = await make(db)
    const response = await ask({ pass })
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'signIn' })
    expect((await send('/wake', { pass })).status).toBe(401)
    expect(agent).not.toHaveBeenCalled()
    for (const [url] of db.answer.mock.calls)
      expect(url).toMatch(
        /^https:\/\/database\.test\/tollab\/assistantPasses\/[\w-]+\/[\w-]{43}\.json$/,
      )
  })

  it('takes a pass no more once its mark is gone', async () => {
    const { ask, db } = setup()
    const pass = await db.open()
    expect((await ask({ pass })).status).toBe(200)
    db.marks.clear()
    expect((await ask({ pass })).status).toBe(401)
  })

  it.each([
    ['a mark without a time', { x: 1 }],
    ['nothing', null],
    ['a time long ago', { at: 1 }],
    ['a time to come', { at: Date.parse('2026-12-24T11:00:00Z') }],
    ['a time that is a text', { at: 'now' }],
  ])('doesn’t trust a database that answers with %s', async (_, body) => {
    const { ask, db, agent } = setup()
    db.answer.mockResolvedValueOnce(Response.json(body))
    expect((await ask()).status).toBe(401)
    expect(agent).not.toHaveBeenCalled()
  })

  it.each([
    ['is down', async () => new Response('x', { status: 500 })],
    ['can’t be reached', async () => Promise.reject(new TypeError('x'))],
    ['sends it elsewhere', async () => Response.redirect('https://evil.test/')],
  ])('answers nobody while the database %s', async (_, fail) => {
    const { ask, db, agent } = setup()
    db.answer.mockImplementationOnce(fail)
    expect((await ask()).status).toBe(503)
    expect(agent).not.toHaveBeenCalled()
  })

  it.each(['', undefined])('refuses everyone while the database is %j', async (url) => {
    const { ask } = setup({ settings: { FIREBASE_DATABASE_URL: url } })
    expect((await ask()).status).toBe(401)
  })

  it('stops a student at the daily limit, and starts over at midnight in Israel', async () => {
    const { ask, agent } = setup()
    for (const left of ['2', '1', '0'])
      expect((await ask()).headers.get('X-Messages-Left')).toBe(left)
    const refused = await ask()
    expect(refused.status).toBe(429)
    expect(await refused.json()).toEqual({ limit: 'student' })
    expect(agent).toHaveBeenCalledTimes(3)
    vi.setSystemTime(new Date('2026-12-24T21:59:00Z'))
    expect((await ask()).status).toBe(429)
    vi.setSystemTime(new Date('2026-12-24T22:01:00Z'))
    expect((await ask()).headers.get('X-Messages-Left')).toBe('2')
  })

  it('holds the limit when many messages come at the same moment', async () => {
    const { ask, agent, db } = setup({ perSite: '100' })
    const pass = await db.open()
    const answers = await Promise.all(Array.from({ length: 20 }, () => ask({ pass })))
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(3)
    expect(agent).toHaveBeenCalledTimes(3)
  })

  it('stops the whole site at its limit, without taking the student’s message', async () => {
    const { ask, env, db } = setup({ perSite: '2' })
    await ask({ pass: await db.open('a') })
    await ask({ pass: await db.open('b') })
    const refused = await ask({ pass: await db.open('c') })
    expect(refused.status).toBe(429)
    expect(await refused.json()).toEqual({ limit: 'site' })
    env.MESSAGES_PER_SITE = '10'
    const answer = await ask({ pass: await db.open('c') })
    expect(answer.headers.get('X-Messages-Left')).toBe('2')
  })

  it.each(['', undefined, 'forty', '-1', '1.5'])(
    'answers nobody when the limit is %j',
    async (limit) => {
      const { ask, env } = setup()
      env.MESSAGES_PER_STUDENT = limit
      expect((await ask()).status).toBe(429)
    },
  )

  it('gives the message back when the agent didn’t start', async () => {
    const { ask, agent } = setup()
    agent.mockResolvedValueOnce(new Response('x', { status: 500 }))
    expect((await ask()).status).toBe(502)
    agent.mockRejectedValueOnce(new TypeError('x'))
    expect((await ask()).status).toBe(502)
    expect((await ask()).headers.get('X-Messages-Left')).toBe('2')
  })

  it('doesn’t clear the new day when it gives back a message of the day before', async () => {
    const { ask, agent } = setup()
    vi.setSystemTime(new Date('2026-12-24T21:59:59Z'))
    let fail
    agent.mockReturnValueOnce(new Promise((resolve) => (fail = resolve)))
    const slow = ask()
    await vi.waitFor(() => expect(agent).toHaveBeenCalledTimes(1))
    vi.setSystemTime(new Date('2026-12-24T22:00:01Z'))
    await ask()
    fail(new Response('x', { status: 500 }))
    await slow
    expect((await ask()).headers.get('X-Messages-Left')).toBe('1')
  })

  it('leaves a stuck agent alone, for everyone, and says for how long', async () => {
    const { ask, send, agent, db } = setup()
    agent.mockResolvedValueOnce(new Response(EXPIRED, { status: 400 }))
    const stuck = await ask()
    expect(stuck.status).toBe(503)
    expect(await stuck.json()).toEqual({ error: 'resting', seconds: 21 * 60 })
    vi.setSystemTime(new Date('2026-12-24T10:20:00Z'))
    const other = await db.open('b')
    expect(await (await ask({ pass: other })).json()).toEqual({ error: 'resting', seconds: 60 })
    expect((await send('/wake')).status).toBe(503)
    expect(agent).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-12-24T10:21:01Z'))
    expect((await ask({ pass: other })).headers.get('X-Messages-Left')).toBe('2')
  })

  it.each([
    ['another fault of the vault', 400, '{"code":"CONFIG_ERROR","message":"Vault not found"}'],
    ['a student’s words', 400, '{"code":"BAD_INPUT","message":"Vault JWT has expired."}'],
    ['the words with another status', 500, EXPIRED],
    ['no JSON', 400, 'Vault JWT has expired'],
    ['null', 400, 'null'],
  ])('doesn’t take %s for a stuck agent', async (_, status, body) => {
    const { ask, agent } = setup()
    agent.mockResolvedValueOnce(new Response(body, { status }))
    expect((await ask()).status).toBe(502)
    expect((await ask()).status).toBe(200)
  })

  it('wakes the agent once in five minutes, however many ask', async () => {
    const { send, agent, db } = setup()
    const pass = await db.open()
    const other = await db.open('b')
    const wakes = Array.from({ length: 20 }, (_, i) =>
      send('/wake', { pass: i % 2 ? pass : other }),
    )
    for (const { status } of await Promise.all(wakes)) expect(status).toBe(204)
    expect(agent).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-12-24T10:05:01Z'))
    await send('/wake')
    expect(agent).toHaveBeenCalledTimes(2)
  })

  it('wakes the agent without counting a message', async () => {
    const { ask, send, agent } = setup()
    expect((await send('/wake')).status).toBe(204)
    expect(agent.mock.calls[0][0]).toBe('https://agent.test/api/v1/prod/agents')
    expect((await ask()).headers.get('X-Messages-Left')).toBe('2')
  })

  it.each([
    ['a long message', question({ prompt: 'x'.repeat(4001) }), 413],
    ['a long context', question({ context: 'x'.repeat(120_001) }), 413],
    ['too many pages', question({ files: Array(6).fill(JPEG) }), 413],
    ['a huge page', question({ files: [new Uint8Array(2_000_001).fill(0xff)] }), 413],
    ['a file that is no photo', question({ files: [new Uint8Array([1, 2, 3])] }), 400],
    ['an empty message', question({ prompt: '' }), 400],
    ['no form', '{"prompt":"Hi"}', 400],
  ])('refuses %s before it counts', async (_, body, status) => {
    const { ask, agent } = setup()
    expect((await ask({ body })).status).toBe(status)
    expect(agent).not.toHaveBeenCalled()
    expect((await ask()).headers.get('X-Messages-Left')).toBe('2')
  })

  it('refuses a request that doesn’t say how large it is', async () => {
    const { ask } = setup()
    expect((await ask({ headers: { 'Content-Length': '' } })).status).toBe(413)
    expect((await ask({ headers: { 'Content-Length': '99999999' } })).status).toBe(413)
  })

  it('answers only Tollab’s own pages, and only at its two addresses', async () => {
    const { ask, send } = setup()
    expect((await ask({ origin: 'https://evil.test' })).status).toBe(403)
    expect((await send('/run')).status).toBe(404)
    const preflight = await send('/ask', { method: 'OPTIONS', pass: null })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toBe('Authorization')
  })

  it('forgets a count two days after the last message', async () => {
    const { ask, env } = setup()
    await ask()
    await env.COUNTS.get('student:student-1').count.alarm()
    expect((await ask()).headers.get('X-Messages-Left')).toBe('2')
  })
})

describe('with another AI service', () => {
  const settings = {
    SERVICE_URL: 'https://service.test/v1/chat/completions',
    SERVICE_REQUEST: '{"model":"some/model","reasoning":{"effort":"low"}}',
    SERVICE_KEY: 'service-key',
  }

  it('asks it with the agent’s instructions, and leaves Kotama alone', async () => {
    const { ask, send, agent } = setup({ settings })
    const response = await ask({ body: question({ files: [JPEG] }) })
    expect(response.status).toBe(200)
    expect(response.headers.get('X-Messages-Left')).toBe('2')
    expect((await send('/wake')).status).toBe(204)
    expect(agent).toHaveBeenCalledTimes(1)
    const [url, init] = agent.mock.calls[0]
    expect(url).toBe(settings.SERVICE_URL)
    expect(init.headers).toEqual({
      Authorization: 'Bearer service-key',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(init.body)).toEqual({
      model: 'some/model',
      reasoning: { effort: 'low' },
      max_tokens: 16_000,
      response_format: { type: 'json_object' },
      stream: true,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Hi\n\nSEMESTER' },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/4A==' } },
          ],
        },
      ],
    })
  })

  it('gives the message back when it refuses, and never rests', async () => {
    const { ask, agent } = setup({ settings, perStudent: '1' })
    agent.mockResolvedValueOnce(new Response(EXPIRED, { status: 400 }))
    expect((await ask()).status).toBe(502)
    expect((await ask()).status).toBe(200)
  })

  it('takes no message when its settings can’t be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { ask, agent, env } = setup({ settings: { ...settings, SERVICE_REQUEST: '{' } })
    expect((await ask()).status).toBe(500)
    expect(agent).not.toHaveBeenCalled()
    expect(env.COUNTS.all.size).toBe(0)
  })

  it('is off, and set up in a way that can be read', () => {
    const config = readFileSync(new URL('./wrangler.toml', import.meta.url), 'utf8')
    expect(config).toMatch(/^SERVICE_URL = ""$/m)
    const request = /^SERVICE_REQUEST = '(.*)'$/m.exec(config)?.[1]
    expect(JSON.parse(request)).toMatchObject({ model: 'deepseek/deepseek-v4.1-flash' })
  })

  // After a change to the agent's text, `pnpm vitest run workers -u` writes it anew.
  it('sends the same instructions as the agent on Kotama has', async () => {
    const read = (name) =>
      readFileSync(new URL(`../../evals/agent/${name}`, import.meta.url), 'utf8')
    const prompt = `### SYSTEM PROMPT\n\n\n### SYSTEM INSTRUCTION\n${read('instruction.md')}\n\n### OUTPUT FORMAT\n${read('return.md')}`
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prompt))
    const { system_prompt_sha256 } = JSON.parse(read('agent.json'))
    expect(Buffer.from(hash).toString('hex')).toBe(system_prompt_sha256)
    const lines = prompt.split('\n').map((line) => `  ${JSON.stringify(line)},\n`)
    await expect(
      `// Written by worker.test.js from evals/agent/. Don't edit it here.\n/* prettier-ignore */\nexport const SYSTEM_PROMPT = [\n${lines.join('')}].join('\\n')\n`,
    ).toMatchFileSnapshot('./prompt.js')
  })
})
