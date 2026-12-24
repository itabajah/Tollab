import { getDatabase, ref, remove, serverTimestamp, set } from 'firebase/database'
import type { FirebaseApp } from 'firebase/app'

const passesOf = (app: FirebaseApp, uid: string) =>
  ref(getDatabase(app), `tollab/assistantPasses/${uid}`)

/**
 * Leaves the mark of a new pass for the assistant, in place of the ones before.
 * Refused until the rules in database.rules.json are live.
 */
export const openPass = (app: FirebaseApp, uid: string, mark: string): Promise<void> =>
  set(passesOf(app, uid), { [mark]: { at: serverTimestamp() } })

export const closePasses = (app: FirebaseApp, uid: string): Promise<void> =>
  remove(passesOf(app, uid))
