/**
 * What Tollab tells its maintainer when something breaks. It must never carry
 * what a student entered: an error's message can quote data, so only its code,
 * its type and the place in the app's own files are taken from it.
 */

/** Keep in step with `problems` in database.rules.json. */
export type ProblemKind =
  'crash' | 'save-failed' | 'save-unreadable' | 'sync-failed' | 'sync-unreadable'

export interface Problem {
  kind: ProblemKind
  /** The error's code or type, such as "PERMISSION_DENIED" or "QuotaExceededError". */
  code: string
  /** Where it was thrown, such as "index-Bx1.js:3:1204". Empty when unknown. */
  where: string
}

const CODE = /^[A-Za-z][\w/-]{0,59}$/

function codeOf(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'unknown'
  const { code, name, message } = error as Record<string, unknown>
  // The database says this only in the message, in two spellings.
  if (typeof message === 'string' && /^permission[ _]denied/i.test(message)) {
    return 'PERMISSION_DENIED'
  }
  for (const value of [code, name]) if (typeof value === 'string' && CODE.test(value)) return value
  return 'unknown'
}

function whereOf(error: unknown): string {
  const stack = error instanceof Error ? error.stack : undefined
  // Only the lines of the stack: the message comes first and may hold anything.
  const lines = (stack ?? '').split('\n').filter((line) => /^\s*at |@https?:/.test(line))
  return /\/assets\/([\w.-]{1,80}\.js:\d{1,9}:\d{1,9})/.exec(lines.join('\n'))?.[1] ?? ''
}

export function describeProblem(kind: ProblemKind, error?: unknown): Problem {
  return { kind, code: codeOf(error), where: whereOf(error) }
}
