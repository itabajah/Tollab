import { describeProblem, type Problem, type ProblemKind } from '@/services/problems/problem'

export interface ProblemReporter {
  report: (kind: ProblemKind, error?: unknown) => void
  /** Who is signed in. Reports made before that wait; without an account none are sent. */
  setUser: (uid: string | null) => void
}

/**
 * Sends each kind of problem at most once per page load, so a failure that
 * repeats can't flood the database. A report that can't be sent is dropped:
 * reporting must never become a problem of its own.
 */
export function createProblemReporter(
  send: (uid: string, problem: Problem) => Promise<void>,
): ProblemReporter {
  const reported = new Set<ProblemKind>()
  let waiting: Problem[] = []
  let uid: string | null = null

  const sendWaiting = () => {
    if (uid === null) return
    for (const problem of waiting) {
      try {
        send(uid, problem).catch(() => {})
      } catch {
        // The cloud isn't there.
      }
    }
    waiting = []
  }

  return {
    report(kind, error) {
      if (reported.has(kind)) return
      reported.add(kind)
      waiting.push(describeProblem(kind, error))
      sendWaiting()
    },
    setUser(next) {
      uid = next
      sendWaiting()
    },
  }
}
