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
  /** Asks once and returns the agent's raw answer. Throws an `AssistantError`. */
  ask: (question: AssistantQuestion) => Promise<unknown>
}

export interface AssistantClientOptions {
  /** The agent's address, without the `/run` at the end. */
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

/**
 * Asks the agent on Kotama. Every question is on its own: what was said before is
 * in the context, so nothing depends on what Kotama remembers.
 */
export function createAssistantClient(options: AssistantClientOptions): AssistantClient {
  const send = options.fetch ?? ((...args) => globalThis.fetch(...args))
  return {
    async ask({ prompt, context, images = [] }) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (options.token) {
        const token = await options.token().catch(() => null)
        if (!token) throw new AssistantError('signIn')
        headers.Authorization = `Bearer ${token}`
        headers['X-Kotama-Auth'] = 'bearer'
      }

      let response: Response
      try {
        response = await send(`${options.url}/run`, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({
            user_prompt: prompt,
            user_context: context,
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
        const slow = error instanceof DOMException && error.name === 'TimeoutError'
        throw new AssistantError(slow ? 'failed' : 'offline')
      }
      if (response.status === 401 || response.status === 403) throw new AssistantError('signIn')
      if (response.status === 429) throw new AssistantError('busy')
      if (!response.ok) throw new AssistantError('failed')
      const result = (await response.json().catch(() => null)) as {
        status?: string
        output?: unknown
      } | null
      if (result?.status !== 'completed') throw new AssistantError('failed')
      return result.output
    },
  }
}
