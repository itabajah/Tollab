import { getDatabase, ref, get, onValue, runTransaction, type Database } from 'firebase/database'
import type { FirebaseApp } from 'firebase/app'
import type { CloudBackend } from './backend'

/**
 * Thin Firebase Realtime Database adapter for the sync engine. One node per
 * user at `tollab/users/<uid>/data` (unchanged from the legacy app, so existing
 * cloud data loads). Deliberately excluded from unit coverage — everything
 * above it is tested against the in-memory fake backend.
 */
const dbPathForUser = (uid: string): string => `tollab/users/${uid}/data`

export function createFirebaseBackend(app: FirebaseApp, uid: string): CloudBackend {
  const db: Database = getDatabase(app)
  const nodeRef = ref(db, dbPathForUser(uid))

  return {
    async load() {
      const snapshot = await get(nodeRef)
      return snapshot.exists() ? (snapshot.val() as unknown) : null
    },
    async update(change) {
      // applyLocally: false keeps guesses made before the server's value is known
      // from reaching the listener as if they were real.
      await runTransaction(nodeRef, change, { applyLocally: false })
    },
    subscribe(onValueChange, onError) {
      return onValue(
        nodeRef,
        (snapshot) => {
          onValueChange(snapshot.exists() ? (snapshot.val() as unknown) : null)
        },
        // RTDB cancels the listener (and only console.warns) on permission/auth
        // loss; forward it so the engine can flip status off 'synced'.
        (error) => onError?.(error),
      )
    },
  }
}
