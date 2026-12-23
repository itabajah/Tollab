import { getFirebaseApp } from './app'
import { createFirebaseAuth } from './auth'
import type { FirebaseConfig } from './config'
import type { CloudSdk } from './lazyCloud'
import { createFirebaseBackend } from '@/services/sync/firebaseBackend'
import { sendProblem } from './problems'

/** The only entry point to the Firebase SDK. Import it dynamically (see lazyCloud.ts). */
export function openCloud(config: FirebaseConfig): CloudSdk {
  const app = getFirebaseApp(config)
  return {
    auth: createFirebaseAuth(app),
    createBackend: (uid) => createFirebaseBackend(app, uid),
    sendProblem: (uid, problem) => sendProblem(app, uid, problem),
  }
}
