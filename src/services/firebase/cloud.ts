import { getFirebaseApp } from './app'
import { createFirebaseAuth } from './auth'
import type { FirebaseConfig } from './config'
import type { CloudSdk } from './lazyCloud'
import { createFirebaseBackend } from '@/services/sync/firebaseBackend'
import { closePasses, openPass } from './passes'
import { sendProblem } from './problems'

/** The only entry point to the Firebase SDK. Import it dynamically (see lazyCloud.ts). */
export function openCloud(config: FirebaseConfig): CloudSdk {
  const app = getFirebaseApp(config)
  const auth = createFirebaseAuth(app)
  return {
    auth,
    passes: {
      open: async (mark) => {
        const uid = (await auth.signedInId?.()) ?? null
        if (uid !== null) await openPass(app, uid, mark)
        return uid
      },
      close: async () => {
        const uid = (await auth.signedInId?.()) ?? null
        if (uid !== null) await closePasses(app, uid)
      },
    },
    createBackend: (uid) => createFirebaseBackend(app, uid),
    sendProblem: (uid, problem) => sendProblem(app, uid, problem),
  }
}
