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

export type AssistantProblem = 'offline' | 'signIn' | 'busy' | 'failed'

export class AssistantError extends Error {
  constructor(readonly problem: AssistantProblem) {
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
  /** The agent's address, which ends in `/agents/` and its name. */
  url: string
  /**
   * The signed-in student's token. Left out when the address is the site's own,
   * where the server that passes the question on has a key.
   */
  token?: () => Promise<string | null>
  fetch?: typeof globalThis.fetch
}

/** The first answer after a quiet hour takes long, and so does a file. */
const TIMEOUT_MS = 90_000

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
  }
}

/** The events of an answer as they arrive. */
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
      const event = /^event: ?(.*)$/m.exec(block)?.[1]?.trim()
      const data = [...block.matchAll(/^data: ?(.*)$/gm)].map(([, line]) => line).join('\n')
      if (event && data) yield { event, data: JSON.parse(data) as StreamEvent['data'] }
    }
    if (done) return
  }
}

/**
 * Asks the agent on Kotama. Every question is on its own: what was said before is
 * in the context, so nothing depends on what Kotama remembers.
 */
export function createAssistantClient(options: AssistantClientOptions): AssistantClient {
  const send = options.fetch ?? ((...args) => globalThis.fetch(...args))
  const signIn = async (): Promise<Record<string, string>> => {
    if (!options.token) return {}
    const token = await options.token().catch(() => null)
    if (!token) throw new AssistantError('signIn')
    return { Authorization: `Bearer ${token}`, 'X-Kotama-Auth': 'bearer' }
  }
  return {
    async wake() {
      try {
        // The list of agents: the smallest thing that needs the agent's server running.
        await send(options.url.replace(/\/[^/]*$/, ''), {
          headers: await signIn(),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch {
        // The question itself says what is wrong.
      }
    },
    async ask({ prompt, context, images = [] }, onText) {
      const headers = { 'Content-Type': 'application/json', ...(await signIn()) }
      let response: Response
      try {
        response = await send(`${options.url}/run/stream`, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({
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
          }),
        })
      } catch (error) {
        throw connectionError(error)
      }
      if (response.status === 401 || response.status === 403) throw new AssistantError('signIn')
      if (response.status === 429) throw new AssistantError('busy')
      if (!response.ok || !response.body) throw new AssistantError('failed')

      let text = ''
      try {
        for await (const { event, data } of readEvents(response.body)) {
          if (event === 'result' && data.status === 'completed') return data.output
          if (event === 'result' || event === 'error') break
          // The model starts over after a fault of its own.
          if (event === 'enter' && data.stage === 'llm_round') text = ''
          if (event === 'token' && data.data?.kind === 'content') {
            text += data.data.text ?? ''
            onText?.(text)
          }
        }
      } catch (error) {
        throw error instanceof SyntaxError ? new AssistantError('failed') : connectionError(error)
      }
      throw new AssistantError('failed')
    },
  }
}
