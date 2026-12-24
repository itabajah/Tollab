import { createSyncController } from '../syncController'
import { createSession } from '../session'
import type { FakeBackend } from '@/services/sync/fakeBackend'
import type { CloudBackend } from '@/services/sync/backend'
import type { AuthService, AuthUser } from '@/services/firebase/auth'
import { createMemoryStorage, type StorageLike } from '@/services/storage/localStore'

/**
 * Whole devices (storage + session + sync) talking to one simulated cloud, each
 * with its own connection that can drop. Only Firebase itself is replaced.
 */
let clock = Date.parse('2026-07-04T12:00:00Z')
export const now = () => new Date((clock += 1000))

function connection(cloud: FakeBackend) {
  let online = true
  let waiting: Array<() => void> = []
  let missed: unknown
  const whenOnline = () =>
    online ? Promise.resolve() : new Promise<void>((resolve) => waiting.push(resolve))
  const listeners = new Set<(raw: unknown) => void>()
  const backend: CloudBackend = {
    load: () => (online ? cloud.load() : Promise.reject(new Error('offline'))),
    update: async (change) => {
      change(null) // Firebase guesses first, before it knows the real value
      await whenOnline()
      await cloud.update(change)
    },
    subscribe: (onValue) => {
      listeners.add(onValue)
      const off = cloud.subscribe((raw) => (online ? onValue(raw) : (missed = raw)))
      return () => {
        listeners.delete(onValue)
        off()
      }
    },
  }
  return {
    backend,
    goOffline: () => (online = false),
    goOnline: () => {
      online = true
      if (missed !== undefined) listeners.forEach((l) => l(missed))
      missed = undefined
      waiting.forEach((resolve) => resolve())
      waiting = []
    },
  }
}

export function device(name: string, cloud: FakeBackend, storage: StorageLike = createMemoryStorage()) {
  let user: AuthUser | null = null
  let duringSignOut = () => {}
  const listeners = new Set<(u: AuthUser | null) => void>()
  const setUser = (next: AuthUser | null) => {
    user = next
    listeners.forEach((l) => l(next))
  }
  const auth: AuthService = {
    currentUser: () => user,
    onChange: (cb) => {
      listeners.add(cb)
      cb(user)
      return () => listeners.delete(cb)
    },
    signIn: async () => setUser({ uid: 'u1', email: 'me@example.com' }),
    signOut: async () => {
      duringSignOut()
      setUser(null)
    },
  }
  const net = connection(cloud)
  let controller: ReturnType<typeof createSyncController> | null = null
  const session = createSession({
    storage,
    now,
    onDirty: () => controller?.notifyLocalChange(),
  })
  controller = createSyncController({
    session,
    storage,
    clientId: name,
    auth,
    now,
    delayFn: async () => {},
    createBackend: () => net.backend,
  })
  const close = () => {
    session.flush()
    session.dispose()
    controller.dispose()
  }
  return {
    session,
    controller,
    storage,
    close,
    firstProfile: session.profilesStore.getState().activeProfileId,
    beforeSignOut: (run: () => void) => (duringSignOut = run),
    ...net,
  }
}

