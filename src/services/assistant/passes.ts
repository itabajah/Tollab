/** Where the marks of passes are kept: the student's own place in the database. */
export interface PassMarks {
  /** Puts this mark in place of the ones before. Returns whose it is, or null when no one is signed in. */
  open: (mark: string) => Promise<string | null>
  /** Removes the student's marks, so that no pass is good any more. */
  close: () => Promise<void>
}

export interface Passes {
  /** The pass to show, or null when no one is signed in. `again` when the last one was refused. */
  get: (again?: boolean) => Promise<string | null>
  /** Makes every pass of the student useless. */
  revoke: () => Promise<void>
}

/** The database takes a pass for 15 minutes (`assistantPasses` in database.rules.json). */
const RENEW_AFTER_MS = 10 * 60_000
/** Without a connection the database never answers. */
const TIMEOUT_MS = 15_000

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

export async function markOf(secret: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return base64url(new Uint8Array(hash))
}

const inTime = <T>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DOMException('No answer', 'TimeoutError')), TIMEOUT_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/**
 * Shows the assistant's gate who is asking, without the sign-in itself: that would
 * open everything the student saved, to whoever runs the gate.
 *
 * A pass is the student's id and a random secret. The database keeps only the
 * secret's hash, its mark, where nobody but the student can write. The gate hashes
 * what it is shown and looks whether that mark is there. So a pass proves who asks,
 * opens nothing, and can't be made from what the database or an address shows. It is
 * only ever in this tab's memory.
 */
export function createPasses(
  marks: PassMarks,
  uid: () => string | null,
  now: () => number = Date.now,
): Passes {
  let pass: { uid: string; text: string; at: number } | null = null
  /** One at a time, or a mark could arrive after the removal that was to take it away. */
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const turn = queue.then(work)
    queue = turn.catch(() => {})
    return turn
  }

  const usable = () =>
    pass !== null && pass.uid === uid() && now() - pass.at < RENEW_AFTER_MS ? pass : null

  return {
    get(again = false) {
      const refused = again ? pass : null
      return inTurn(async () => {
        // Another question may have brought a new one by now.
        if (pass === refused) pass = null
        const kept = usable()
        if (kept) return kept.text
        const secret = base64url(crypto.getRandomValues(new Uint8Array(32)))
        const at = now()
        const owner = await inTime(marks.open(await markOf(secret)))
        pass = owner === null ? null : { uid: owner, text: `${owner}.${secret}`, at }
        return pass?.text ?? null
      })
    },
    revoke() {
      return inTurn(async () => {
        pass = null
        await inTime(marks.close())
      })
    },
  }
}
