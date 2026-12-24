import type { PassMarks } from '@/services/assistant/passes'
import type { CloudBackend } from '@/services/sync/backend'
import type { Problem } from '@/services/problems/problem'
import type { StorageLike } from '@/services/storage/localStore'
import { STORAGE_KEYS } from '@/services/storage/keys'
import type { AuthService, AuthUser } from './auth'

/** What the Firebase SDK provides once it has loaded. */
export interface CloudSdk {
  auth: AuthService
  /** For the assistant's gate. */
  passes: PassMarks
  createBackend: (uid: string) => CloudBackend
  sendProblem: (uid: string, problem: Problem) => Promise<void>
}

export interface LazyCloudOptions {
  storage: StorageLike
  /** Downloads the SDK. Called again after a failure. */
  load: () => Promise<CloudSdk>
  /** Runs its argument once the page has had time to draw. */
  whenIdle: (run: () => void) => void
  /** Pause before trying a failed background download again. */
  retryMs?: number
}

const SIGNED_OUT = '0'
const SIGNED_IN = '1'

/**
 * Puts off downloading the Firebase SDK, over a quarter of the app's code, until
 * it is needed: right after the first paint for someone who may be signed in,
 * and otherwise when they open the sign-in screen. Only a browser that is known
 * to be signed out skips the download, so a session started by an older version
 * keeps syncing.
 */
export function createLazyCloud(options: LazyCloudOptions): CloudSdk {
  const { storage, load, whenIdle } = options
  const retryMs = options.retryMs ?? 15_000

  let sdk: CloudSdk | null = null
  let loading: Promise<CloudSdk> | null = null
  const listeners = new Map<(user: AuthUser | null) => void, (() => void) | null>()

  const remember = (user: AuthUser | null) => {
    try {
      storage.setItem(STORAGE_KEYS.SIGNED_IN, user ? SIGNED_IN : SIGNED_OUT)
    } catch {
      // Only costs an extra download next time.
    }
  }

  const attach = (callback: (user: AuthUser | null) => void) => {
    listeners.set(callback, sdk!.auth.onChange(callback))
  }

  const ensure = (): Promise<CloudSdk> => {
    loading ??= load().then(
      (loaded) => {
        sdk = loaded
        loaded.auth.onChange(remember)
        for (const callback of listeners.keys()) attach(callback)
        return loaded
      },
      (error: unknown) => {
        loading = null
        throw error
      },
    )
    return loading
  }

  /** Someone who is signed in may ask before the background download is done. */
  const signedInSdk = async () =>
    sdk ?? (storage.getItem(STORAGE_KEYS.SIGNED_IN) === SIGNED_IN ? ensure() : null)

  const loadInBackground = () => {
    ensure().catch(() => setTimeout(loadInBackground, retryMs))
  }

  if (storage.getItem(STORAGE_KEYS.SIGNED_IN) !== SIGNED_OUT) whenIdle(loadInBackground)

  return {
    auth: {
      currentUser: () => sdk?.auth.currentUser() ?? null,
      onChange: (callback) => {
        listeners.set(callback, null)
        if (sdk) attach(callback)
        return () => {
          listeners.get(callback)?.()
          listeners.delete(callback)
        }
      },
      // Browsers block a sign-in window that opens too long after the click, so
      // the SDK should already be there by then.
      prepare: () => void ensure().catch(() => {}),
      signIn: async () => (sdk ?? (await ensure())).auth.signIn(),
      signOut: async () => (sdk ?? (await ensure())).auth.signOut(),
    },
    passes: {
      open: async (mark) => (await signedInSdk())?.passes.open(mark) ?? null,
      close: async () => (await signedInSdk())?.passes.close(),
    },
    createBackend: (uid) => {
      if (!sdk) throw new Error('The cloud is not loaded yet') // only signed-in users get here
      return sdk.createBackend(uid)
    },
    sendProblem: async (uid, problem) => sdk?.sendProblem(uid, problem),
  }
}
