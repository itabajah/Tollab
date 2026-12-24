import type { StorageLike } from '@/services/storage/localStore'
import type { CloudBackend } from '@/services/sync/backend'
import {
  createSyncEngine,
  type SyncEngine,
  type SyncEngineOptions,
} from '@/services/sync/SyncEngine'
import type { AuthService } from '@/services/firebase/auth'
import { samePayload, type CloudPayload } from '@/domain/merge'
import { claimStorage, forgetOwner } from '@/services/storage/accounts'
import { createStorageSyncHost } from './syncHost'
import { createSyncStore, type SyncStore } from './syncStore'
import type { Session } from './session'

export interface SyncControllerOptions {
  session: Session
  storage: StorageLike
  clientId: string
  auth: AuthService
  createBackend: (uid: string) => CloudBackend
  /** Passed on from the sync engine. */
  onProblem?: SyncEngineOptions['onProblem']
  now?: () => Date
  debounceMs?: number
  /** Passed through to the engine's initial-load retry (tests inject a no-op). */
  delayFn?: (ms: number) => Promise<void>
}

export type ForgetResult =
  | 'removed'
  /** Still signed in: not everything is in the cloud, or that can't be checked. */
  | 'notSynced'
  /** Still signed in: a study session is being timed, which only this browser knows. */
  | 'timing'
  /** Signed out, but something changed at the last moment, so the data stayed. */
  | 'kept'

/** Without a connection, a cloud write waits instead of failing. */
const CONFIRM_TIMEOUT_MS = 15_000

export interface SyncController {
  store: SyncStore
  notifyLocalChange: () => void
  flush: () => Promise<void>
  /** Call when a sign-in button appears. */
  prepareSignIn: () => void
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  /**
   * Signs out and removes the account's data from this browser, but only when the
   * cloud is sure to hold all of it. Otherwise nothing is removed.
   */
  signOutAndForget: () => Promise<ForgetResult>
  /** Replaces a cloud copy that can't be read with this browser's data. */
  replaceCloud: () => Promise<void>
  dispose: () => void
}

/**
 * Owns the sync-engine lifecycle across auth state. On sign-in it spins up an
 * engine against a fresh backend for the user and starts it; on sign-out it
 * tears the engine down. Local changes and flushes forward to the active engine
 * (no-ops when signed out).
 */
export function createSyncController(options: SyncControllerOptions): SyncController {
  const { session, storage, clientId, auth, createBackend } = options
  const store = createSyncStore('idle')

  let engine: SyncEngine | null = null
  // Identifies the current engine so a torn-down engine's late onStatus
  // callbacks (its start() may resolve after stop) can't overwrite the status.
  let engineToken: object | null = null
  let startPromise: Promise<void> = Promise.resolve()

  const startEngine = (uid: string) => {
    // Tear down any existing engine first, so a direct account switch (A→B with
    // no intervening sign-out) can't leak engine A's subscription into B's session.
    stopEngine()
    const token = {}
    engineToken = token
    const backend = createBackend(uid)
    engine = createSyncEngine({
      backend,
      host: createStorageSyncHost(storage, session, uid),
      clientId,
      ...(options.debounceMs !== undefined ? { debounceMs: options.debounceMs } : {}),
      ...(options.now ? { now: options.now } : {}),
      ...(options.onProblem ? { onProblem: options.onProblem } : {}),
      ...(options.delayFn ? { delayFn: options.delayFn } : {}),
      onStatus: (status) => {
        if (engineToken === token) store.getState().setStatus(status)
      },
    })
    // start() sets 'error' internally on failure; swallow the rejection so the
    // auto-login path (which doesn't always await signIn) can't raise an
    // unhandled promise rejection.
    startPromise = engine.start().catch(() => {})
  }

  const stopEngine = () => {
    engineToken = null
    engine?.stop()
    engine = null
  }

  const confirmInCloud = async (current: SyncEngine): Promise<CloudPayload | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), CONFIRM_TIMEOUT_MS)
    })
    try {
      return await Promise.race([current.confirmInCloud().catch(() => null), timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  /** A timer whose semester is gone, or belongs to another account, is on no screen to stop. */
  const isTiming = () => {
    const { timer } = session.studyTimer.getState()
    const { profiles, activeProfileId } = session.profilesStore.getState()
    if (!timer || !profiles.some((p) => p.id === timer.profileId)) return false
    const { semesters } = session.appStore.getState().data
    return timer.profileId !== activeProfileId || semesters.some((s) => s.id === timer.semesterId)
  }

  /** Whether this browser still holds exactly what the cloud was confirmed to hold. */
  const isUnchanged = (uid: string, confirmed: CloudPayload): boolean => {
    try {
      const local = createStorageSyncHost(storage, session, uid).getLocalPayload()
      return session.flush() && !isTiming() && samePayload(local, confirmed)
    } catch {
      return false // another tab switched accounts
    }
  }

  const unsubscribe = auth.onChange((user) => {
    if (user) {
      store.getState().setUserEmail(user.email)
      try {
        stopEngine() // before its account's data is put away
        session.flush()
        if (claimStorage(storage, user.uid)) {
          session.reopen()
          store.getState().setAccountSwitched(true)
        }
      } catch {
        // No room to keep the accounts apart, so don't mix them.
        store.getState().setStatus('error')
        return
      }
      startEngine(user.uid)
    } else {
      stopEngine()
      store.getState().setUserEmail(null)
      store.getState().setAccountSwitched(false)
      store.getState().setStatus('idle')
    }
  })

  return {
    store,
    notifyLocalChange: () => engine?.notifyLocalChange(),
    flush: async () => {
      if (engine) await engine.flush()
    },
    prepareSignIn: () => auth.prepare?.(),
    signIn: async () => {
      await auth.signIn()
      await startPromise
    },
    signOut: () => auth.signOut(),
    signOutAndForget: async () => {
      if (isTiming()) return 'timing'
      const uid = auth.currentUser()?.uid
      if (!engine || uid === undefined || !session.flush()) return 'notSynced'
      const confirmed = await confirmInCloud(engine)
      if (confirmed === null || !isUnchanged(uid, confirmed)) return 'notSynced'
      await auth.signOut()
      // It would take the removal for deletions, and delete the cloud copy too.
      stopEngine()
      if (!isUnchanged(uid, confirmed)) return 'kept'
      forgetOwner(storage)
      session.reopen()
      return 'removed'
    },
    replaceCloud: async () => {
      if (engine) await engine.replaceCloud()
    },
    dispose: () => {
      unsubscribe()
      stopEngine()
    },
  }
}
