/**
 * Tollab's assistant gate — Cloudflare Worker.
 *
 * The assistant's agent runs on Kotama and costs money per message, so the site
 * doesn't talk to it directly. This worker stands in between and
 *   1. answers only students who are signed in to Tollab with Google,
 *   2. counts messages, per student and for the whole site, and stops at a daily
 *      limit. The counting is done here, so changing the site's code in a browser
 *      doesn't get around it,
 *   3. keeps the key of the agent, which must never reach a browser,
 *   4. passes on only the question. Kotama isn't told who asked.
 *
 * With `SERVICE_URL` it asks another AI service instead of Kotama; see service.js.
 *
 * Deploy and settings: see README.md in this folder.
 */
import { Buffer } from 'node:buffer'
import { serviceRequest } from './service.js'

// Browser origins allowed to call this worker.
const ALLOWED_ORIGINS = [
  'https://tollab.co.il',
  'https://www.tollab.co.il',
  'http://localhost:5173',
]

const KEYS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
/** Clocks differ a little. */
const CLOCK_SLACK_S = 60

/** What the app sends stays well below these. They bound the cost of one message. */
const PROMPT_MAX = 4_000
const CONTEXT_MAX = 120_000
const FILES_MAX = 5
const FILE_BYTES_MAX = 2_000_000
const BODY_BYTES_MAX = 10_500_000
const ANSWER_SECONDS_MAX = 90

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Now and then the agent's server wakes up with an expired pass to its own vault
 * (seen in December 2026). Then every question fails until the server has been
 * left alone for about 20 minutes, and each request, a wake too, may put that off.
 */
const REST_MS = 21 * 60 * 1000

/** Told by the whole error, so that nothing a student sends can be taken for it. */
function isStuck(status, body) {
  if (status !== 400) return false
  try {
    const { code, message } = JSON.parse(body)
    return code === 'CONFIG_ERROR' && /^Failed to build .*: Vault JWT has expired\.?$/.test(message)
  } catch {
    return false
  }
}

/** The agent stays ready for longer than this, so one wake in this time is enough. */
const WAKE_EVERY_MS = 5 * 60 * 1000

class Refusal extends Error {
  constructor(status, body) {
    super(`refused with ${status}`)
    this.status = status
    this.body = body
  }
}

/** Google's public keys, kept for as long as Google says they are good. */
let publicKeys = { until: 0, byId: new Map() }

async function publicKey(id, now) {
  if (now >= publicKeys.until) {
    const response = await fetch(KEYS_URL)
    if (!response.ok) throw new Refusal(503, { error: 'keys' })
    const maxAge = /max-age=(\d+)/.exec(response.headers.get('Cache-Control') ?? '')?.[1] ?? 0
    const { keys } = await response.json()
    const byId = new Map(keys.map((key) => [key.kid, key]))
    publicKeys = { until: now + Number(maxAge) * 1000, byId }
  }
  const jwk = publicKeys.byId.get(id)
  if (!jwk) return null
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  return crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify'])
}

const readPart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/**
 * The id of the student a Firebase sign-in token belongs to, or null when the
 * token isn't good. The checks are the ones Firebase lists:
 * https://firebase.google.com/docs/auth/admin/verify-id-tokens
 */
export async function studentOf(token, projectId, now = Date.now()) {
  const parts = token.split('.')
  if (parts.length !== 3 || !projectId) return null
  let header, claims
  try {
    header = readPart(parts[0])
    claims = readPart(parts[1])
  } catch {
    return null
  }
  const seconds = now / 1000
  const good =
    header?.alg === 'RS256' &&
    claims?.aud === projectId &&
    claims.iss === `https://securetoken.google.com/${projectId}` &&
    claims.exp > seconds - CLOCK_SLACK_S &&
    claims.iat < seconds + CLOCK_SLACK_S &&
    claims.auth_time < seconds + CLOCK_SLACK_S &&
    typeof claims.sub === 'string' &&
    claims.sub !== '' &&
    // An account without Google costs nothing to make, so each would bring a new limit.
    claims.firebase?.sign_in_provider === 'google.com'
  if (!good) return null
  const key = await publicKey(header.kid, now)
  if (!key) return null
  const signature = Buffer.from(parts[2], 'base64url')
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed)
  return valid ? claims.sub : null
}

/**
 * Counts the messages of one day. There is one for every student and one for the
 * whole site, and each handles its requests in turn, so two messages at the same
 * moment can't both take the last place. The one for the site also remembers when
 * the agent was last woken and until when it is to be left alone. All of it is gone two days after the last message.
 */
export class MessageCount {
  constructor(state) {
    this.storage = state.storage
  }

  async fetch(request) {
    return Response.json(await this.handle(await request.json()))
  }

  async handle({ action, day, limit, until }) {
    if (action === 'rest') {
      await this.storage.put('restUntil', until)
      return { ok: true }
    }
    const kept = await this.storage.get('count')
    const used = kept?.day === day ? kept.used : 0
    if (action === 'giveBack') {
      // Not when a new day has started since: that would clear its count.
      if (used > 0) await this.storage.put('count', { day, used: used - 1 })
      return { ok: true }
    }
    const restUntil = (await this.storage.get('restUntil')) ?? 0
    if (restUntil > Date.now()) return { ok: false, restUntil }
    if (action === 'wake') {
      const wokenAt = (await this.storage.get('wokenAt')) ?? 0
      const awake = Date.now() - wokenAt < WAKE_EVERY_MS
      if (!awake) {
        await this.storage.put('wokenAt', Date.now())
        await this.storage.setAlarm(Date.now() + 2 * DAY_MS)
      }
      return { ok: true, awake }
    }
    if (used >= limit) return { ok: false }
    await this.storage.put('count', { day, used: used + 1 })
    await this.storage.setAlarm(Date.now() + 2 * DAY_MS)
    return { ok: true, left: limit - used - 1 }
  }

  async alarm() {
    await this.storage.deleteAll()
  }
}

/** The day in Israel, so that the limit starts over at the students' midnight. */
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date())

/** A setting that is missing or misspelled must not mean "no limit". */
function limitOf(value) {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? limit : 0
}

const resting = (restUntil) =>
  new Refusal(503, { error: 'resting', seconds: Math.ceil((restUntil - Date.now()) / 1000) })

function counters(env, student) {
  const day = today()
  const tell = async (name, message) => {
    const count = env.COUNTS.get(env.COUNTS.idFromName(name))
    const response = await count.fetch('https://count/', {
      method: 'POST',
      body: JSON.stringify({ day, ...message }),
    })
    return response.json()
  }
  const mine = `student:${student}`
  return {
    /** Takes a message from both counts, or throws. Returns how many the student has left. */
    async take() {
      const own = await tell(mine, { action: 'take', limit: limitOf(env.MESSAGES_PER_STUDENT) })
      if (!own.ok) throw new Refusal(429, { limit: 'student' })
      const site = await tell('site', { action: 'take', limit: limitOf(env.MESSAGES_PER_SITE) })
      if (!site.ok) {
        await tell(mine, { action: 'giveBack' })
        throw site.restUntil ? resting(site.restUntil) : new Refusal(429, { limit: 'site' })
      }
      return own.left
    },
    giveBack: () =>
      Promise.all([tell(mine, { action: 'giveBack' }), tell('site', { action: 'giveBack' })]),
    /** Whether the agent should be woken now. Throws while it is to be left alone. */
    async mayWake() {
      const { restUntil, awake } = await tell('site', { action: 'wake' })
      if (restUntil) throw resting(restUntil)
      return !awake
    },
    rest: (until) => tell('site', { action: 'rest', until }),
  }
}

/** The student's question. Nothing else of the request is passed on. */
async function readQuestion(request) {
  const size = Number(request.headers.get('Content-Length'))
  if (!(size > 0 && size <= BODY_BYTES_MAX)) throw new Refusal(413, { error: 'size' })
  let form
  try {
    form = await request.formData()
  } catch {
    throw new Refusal(400, { error: 'form' })
  }
  const prompt = form.get('prompt')
  const context = form.get('context')
  const files = form.getAll('file')
  if (typeof prompt !== 'string' || typeof context !== 'string' || prompt === '')
    throw new Refusal(400, { error: 'question' })
  if (files.some((file) => typeof file === 'string')) throw new Refusal(400, { error: 'file' })
  if (
    prompt.length > PROMPT_MAX ||
    context.length > CONTEXT_MAX ||
    files.length > FILES_MAX ||
    files.some((file) => file.size > FILE_BYTES_MAX)
  )
    throw new Refusal(413, { error: 'size' })

  const images = []
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer())
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Refusal(400, { error: 'file' })
    images.push(bytes.toString('base64'))
  }
  return { prompt, context, images }
}

const agentHeaders = (env) => ({ 'X-API-Key': env.KOTAMA_KEY, 'X-Kotama-Auth': 'api_key' })

/** The question as Kotama takes it. */
const kotamaRequest = (env, { prompt, context, images }) => ({
  url: `${env.AGENT_URL}/run/stream`,
  headers: agentHeaders(env),
  body: {
    user_prompt: prompt,
    user_context: context,
    token_streaming: true,
    wall_clock_timeout: ANSWER_SECONDS_MAX,
    ...(images.length > 0
      ? {
          files_input: images.map((data) => ({ type: 'image', mime_type: 'image/jpeg', data })),
        }
      : {}),
  },
})

async function ask(request, env, student) {
  const question = await readQuestion(request)
  const { url, headers, body } = env.SERVICE_URL
    ? serviceRequest(env, question)
    : kotamaRequest(env, question)
  const counts = counters(env, student)
  const left = await counts.take()
  const answer = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!answer?.ok || !answer.body) {
    // The agent never started, so the message doesn't count.
    await counts.giveBack()
    if (answer && !env.SERVICE_URL && isStuck(answer.status, await answer.text())) {
      const until = Date.now() + REST_MS
      await counts.rest(until)
      throw resting(until)
    }
    throw new Refusal(answer?.status === 429 ? 503 : 502, { error: 'agent' })
  }
  return new Response(answer.body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      'X-Messages-Left': String(left),
    },
  })
}

/**
 * Gets the agent's server running, which takes a while after a quiet hour. Once in a
 * few minutes for the whole site, however often it is asked for. Only Kotama needs it.
 */
async function wake(env, student) {
  if (!env.SERVICE_URL && (await counters(env, student).mayWake())) {
    const agents = env.AGENT_URL.replace(/\/[^/]*$/, '')
    await fetch(agents, { headers: agentHeaders(env) }).catch(() => null)
  }
  return new Response(null, { status: 204 })
}

async function answerTo(request, env) {
  const { pathname } = new URL(request.url)
  const route = `${request.method} ${pathname}`
  if (route !== 'POST /ask' && route !== 'POST /wake') throw new Refusal(404, { error: 'address' })
  const token = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1]
  const student = token ? await studentOf(token, env.FIREBASE_PROJECT_ID) : null
  if (!student) throw new Refusal(401, { error: 'signIn' })
  return pathname === '/ask' ? ask(request, env, student) : wake(env, student)
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    if (!ALLOWED_ORIGINS.includes(origin)) {
      return new Response('Origin not allowed', { status: 403, headers: { Vary: 'Origin' } })
    }
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Expose-Headers': 'X-Messages-Left',
      Vary: 'Origin',
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Max-Age': '86400' },
      })
    }
    let response
    try {
      response = await answerTo(request, env)
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error)
      response =
        error instanceof Refusal
          ? Response.json(error.body, { status: error.status })
          : Response.json({ error: 'fault' }, { status: 500 })
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value)
    return response
  },
}
