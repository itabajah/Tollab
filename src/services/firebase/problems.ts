import { getDatabase, ref, serverTimestamp, set } from 'firebase/database'
import type { FirebaseApp } from 'firebase/app'
import type { Problem } from '@/services/problems/problem'

/** The file this code was built into. Its name changes with every version. */
const BUILD = import.meta.url.split('/').pop() ?? ''

/**
 * Stores a problem at `tollab/problems/<uid>/<kind>`, over the previous one of
 * that kind. Nobody can read it through the app; the maintainer sees it in the
 * Firebase console. Refused until the rules in database.rules.json are live.
 */
export async function sendProblem(app: FirebaseApp, uid: string, problem: Problem): Promise<void> {
  const { kind, code, where } = problem
  await set(ref(getDatabase(app), `tollab/problems/${uid}/${kind}`), {
    at: serverTimestamp(),
    build: BUILD,
    code,
    where,
  })
}
