import { initializeApp, type FirebaseApp } from 'firebase/app'
import type { FirebaseConfig } from './config'

let cachedApp: FirebaseApp | null = null

/** Initializes the Firebase app once. */
export function getFirebaseApp(config: FirebaseConfig): FirebaseApp {
  if (cachedApp === null) {
    // Drop undefined optional keys — Firebase's options reject them under
    // exactOptionalPropertyTypes.
    const options = Object.fromEntries(
      Object.entries(config).filter(([, value]) => value !== undefined),
    )
    cachedApp = initializeApp(options)
  }
  return cachedApp
}
