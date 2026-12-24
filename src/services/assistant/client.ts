/** A page the assistant looks at, base64 without the `data:` part. */
export interface AssistantImage {
  mimeType: string
  data: string
}

export interface AssistantQuestion {
  prompt: string
  context: string
  images?: AssistantImage[]
}

/**
 * - `limit`, `siteLimit`: today's messages are used up, the student's own or everyone's
 * - `resting`: the agent is stuck, and only recovers when it is left alone for a while
 */
export type AssistantProblem =
  'offline' | 'signIn' | 'busy' | 'limit' | 'siteLimit' | 'resting' | 'failed'

export class AssistantError extends Error {
  constructor(
    readonly problem: AssistantProblem,
    /** For `resting`: how long to leave the agent alone. */
    readonly restMs = 0,
  ) {
    super(`The assistant didn't answer: ${problem}`)
    this.name = 'AssistantError'
  }
}

export interface AssistantClient {
  /**
   * Asks once and returns the agent's raw answer. Throws an `AssistantError`.
   * `onText` gets the answer while it is being written, each time from its start.
   */
  ask: (question: AssistantQuestion, onText?: (text: string) => void) => Promise<unknown>
  /** Gets the agent ready, so that the first answer after a quiet hour comes sooner. */
  wake: () => Promise<void>
}

export interface AssistantClientOptions {
  /**
   * The address of Tollab's gate (`workers/assistant/`). Without a `pass`, that of
   * the agent on the site's own server, which has a key: it ends in `/agents/` and
   * the agent's name.
   */
  url: string
  /** Shows the gate who is asking (`passes.ts`). Null when no one is signed in. */
  pass?: (again?: boolean) => Promise<string | null>
  /** Told how many messages the student has left today, when the gate says so. */
  onLeft?: (left: number) => void
  fetch?: typeof globalThis.fetch
}

/** The first answer after a quiet hour takes long, and so does a file. */
const TIMEOUT_MS = 90_000

/** How long the agent has to be left alone once it is stuck. Also in `workers/assistant/`. */
const REST_MS = 21 * 60_000

const connectionError = (error: unknown) =>
  new AssistantError(
    error instanceof DOMException && error.name === 'TimeoutError' ? 'failed' : 'offline',
  )

interface StreamEvent {
  event: string
  data: {
    stage?: string
    status?: string
    output?: unknown
    data?: { kind?: string; text?: string }
    /** From another AI service, whose events have no name. */
    choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]
    error?: unknown
  }
}

/** The events of an answer as they arrive. Those of another service than Kotama are `chunk`s. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let waiting = ''
  for (;;) {
    const { done, value } = await reader.read()
    waiting += done ? decoder.decode() + '\n\n' : decoder.decode(value, { stream: true })
    const blocks = waiting.split(/\r?\n\r?\n/)
    waiting = blocks.pop() ?? ''
    for (const block of blocks) {
      const event = /^event: ?(.*)$/m.exec(block)?.[1]?.trim() ?? 'chunk'
      const data = [...block.matchAll(/^data: ?(.*)$/gm)].map(([, line]) => line).join('\n')
      if (data && data !== '[DONE]') yield { event, data: JSON.parse(data) as StreamEvent['data'] }
    }
    if (done) return
  }
}

/**
 * The agent's server can't get at the model's key, because its pass to it has
 * expired. The whole message, so that nothing else is taken for it.
 */
const STUCK = /^Failed to build .*: Vault JWT has expired\.?$/

interface Refusal {
  limit?: string
  error?: string
  seconds?: number
  code?: string
  message?: string
}

/** What a refusal means. */
async function problemOf(response: Response): Promise<AssistantError> {
  const { status } = response
  const body = await response.text().catch(() => '')
  const said = (() => {
    try {
      return JSON.parse(body) as Refusal | null
    } catch {
      return null
    }
  })()
  if (said?.error === 'resting') return new AssistantError('resting', (said.seconds ?? 0) * 1000)
  // Without the gate, the agent's own words.
  if (status === 400 && said?.code === 'CONFIG_ERROR' && STUCK.test(said.message ?? ''))
    return new AssistantError('resting', REST_MS)
  if (status === 401 || status === 403) return new AssistantError('signIn')
  if (said?.limit === 'student') return new AssistantError('limit')
  if (said?.limit === 'site') return new AssistantError('siteLimit')
  return new AssistantError(status === 429 || status === 503 ? 'busy' : 'failed')
}

/** The gate takes the pages as files, a quarter smaller than as text. */
function formOf({ prompt, context, images = [] }: AssistantQuestion): FormData {
  const form = new FormData()
  form.set('prompt', prompt)
  form.set('context', context)
  images.forEach(({ mimeType, data }, index) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
    form.append('file', new Blob([bytes], { type: mimeType }), `page-${index + 1}.jpg`)
  })
  return form
}

const kotamaQuestion = ({ prompt, context, images = [] }: AssistantQuestion): string =>
  JSON.stringify({
    user_prompt: prompt,
    user_context: context,
    token_streaming: true,
    wall_clock_timeout: TIMEOUT_MS / 1000,
    ...(images.length > 0
      ? {
          files_input: images.map(({ mimeType, data }) => ({
            type: 'image',
            mime_type: mimeType,
            data,
          })),
        }
      : {}),
  })

/**
 * Asks the agent on Kotama, through Tollab's gate or the site's own server. Either may
 * ask another AI service instead, so an answer is read in both forms. Every question is
 * on its own: what was said before is in the context, so nothing depends on what
 * Kotama remembers.
 */
export function createAssistantClient(options: AssistantClientOptions): AssistantClient {
  const { url, pass, onLeft } = options
  const send = options.fetch ?? ((...args) => globalThis.fetch(...args))
  const showPass = async (again: boolean): Promise<Record<string, string>> => {
    const shown = await pass?.(again).catch((error: unknown) => {
      const late = error instanceof DOMException && error.name === 'TimeoutError'
      throw new AssistantError(late ? 'offline' : 'failed')
    })
    if (!shown) throw new AssistantError('signIn')
    return { Authorization: `Bearer ${shown}` }
  }
  return {
    async wake() {
      try {
        const signal = AbortSignal.timeout(TIMEOUT_MS)
        if (pass)
          await send(`${url}/wake`, { method: 'POST', headers: await showPass(false), signal })
        // The list of agents: the smallest thing that needs the agent's server running.
        else await send(url.replace(/\/[^/]*$/, ''), { signal })
      } catch {
        // The question itself says what is wrong.
      }
    },
    async ask(question, onText) {
      const post = async (again = false): Promise<Response> => {
        const request: RequestInit = pass
          ? { headers: await showPass(again), body: formOf(question) }
          : { headers: { 'Content-Type': 'application/json' }, body: kotamaQuestion(question) }
        return send(pass ? `${url}/ask` : `${url}/run/stream`, {
          method: 'POST',
          signal: AbortSignal.timeout(TIMEOUT_MS),
          ...request,
        }).catch((error: unknown) => {
          throw connectionError(error)
        })
      }
      let response = await post()
      // Another device or tab of the student puts its own pass in place of this one's.
      if (pass && response.status === 401) {
        response = await post(true)
        if (response.status === 401) throw new AssistantError('failed')
      }
      if (!response.ok) throw await problemOf(response)
      if (!response.body) throw new AssistantError('failed')
      const left = response.headers.get('X-Messages-Left')
      if (left !== null) onLeft?.(Number(left))

      let text = ''
      try {
        for await (const { event, data } of readEvents(response.body)) {
          if (event === 'result' && data.status === 'completed') return data.output
          if (event === 'result' || event === 'error' || data.error) break
          // The model starts over after a fault of its own.
          if (event === 'enter' && data.stage === 'llm_round') text = ''
          if (event === 'token' && data.data?.kind === 'content') {
            text += data.data.text ?? ''
            onText?.(text)
          }
          const choice = event === 'chunk' ? data.choices?.[0] : undefined
          if (choice?.delta?.content) {
            text += choice.delta.content
            onText?.(text)
          }
          if (choice?.finish_reason === 'stop') return text
          // Cut off, or stopped by a fault.
          if (choice?.finish_reason) break
        }
      } catch (error) {
        throw error instanceof SyntaxError ? new AssistantError('failed') : connectionError(error)
      }
      throw new AssistantError('failed')
    },
  }
}
