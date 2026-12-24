import { createSyncController } from './syncController'
import { createSession } from './session'
import { createFakeBackend, type FakeBackend } from '@/services/sync/fakeBackend'
import { buildCloudRecord } from '@/services/sync/protocol'
import type { AuthService, AuthUser } from '@/services/firebase/auth'
import { createMemoryStorage, loadProfiles } from '@/services/storage/localStore'
import { profileKey } from '@/services/storage/keys'
import { appDataSchema, semesterSchema } from '@/domain/model'
import type { CloudPayload } from '@/domain/merge'

const NOW = new Date('2026-07-04T12:00:00Z')

/** A controllable AuthService whose state can be driven from the test. */
function makeFakeAuth() {
  let user: AuthUser | null = null
  const listeners = new Set<(u: AuthUser | null) => void>()
  const emit = () => listeners.forEach((l) => l(user))
  const auth: AuthService = {
    currentUser: () => user,
    onChange: (cb) => {
      listeners.add(cb)
      cb(user)
      return () => listeners.delete(cb)
    },
    signIn: async () => {
      user = { uid: 'u1', email: 'student@technion.ac.il' }
      emit()
    },
    signOut: async () => {
      user = null
      emit()
    },
  }
  /** Drives an arbitrary auth state (used to test a direct A→B account switch). */
  const emitUser = (next: AuthUser | null) => {
    user = next
    emit()
  }
  return { auth, emitUser }
}

function setup() {
  const storage = createMemoryStorage()
  const session = createSession({ storage, now: () => NOW })
  const { auth, emitUser } = makeFakeAuth()
  const backends: FakeBackend[] = []
  const controller = createSyncController({
    session,
    storage,
    clientId: 'client-me',
    auth,
    now: () => NOW,
    debounceMs: 500,
    delayFn: async () => {},
    createBackend: () => {
      const backend = createFakeBackend()
      backends.push(backend)
      return backend
    },
  })
  return {
    session,
    storage,
    controller,
    emitUser,
    getBackend: () => backends[backends.length - 1] ?? null,
    getBackends: () => backends,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createSyncController', () => {
  it('starts idle and unauthenticated', () => {
    const { controller } = setup()
    expect(controller.store.getState().status).toBe('idle')
    expect(controller.store.getState().userEmail).toBeNull()
  })

  it('starts the engine and records the user on sign-in', async () => {
    const { controller, getBackend } = setup()
    await controller.signIn()
    // start() pushes once and marks synced.
    expect(controller.store.getState().userEmail).toBe('student@technion.ac.il')
    expect(getBackend()!.saved.length).toBeGreaterThanOrEqual(1)
    expect(controller.store.getState().status).toBe('synced')
  })

  it('forwards debounced local changes to the engine', async () => {
    vi.useFakeTimers()
    const { controller, session, getBackend } = setup()
    await controller.signIn()
    const backend = getBackend()!
    backend.saved.length = 0

    session.appStore.getState().addSemester('Spring 2026')
    controller.notifyLocalChange()
    await vi.advanceTimersByTimeAsync(500)
    expect(backend.saved).toHaveLength(1)
  })

  it('applies a genuine remote update to the session', async () => {
    const { controller, session, getBackend } = setup()
    await controller.signIn()
    const activeId = session.profilesStore.getState().activeProfileId

    const remotePayload: CloudPayload = {
      activeProfileId: activeId,
      profiles: [
        {
          id: activeId,
          name: 'Cloud Name',
          lastModified: NOW.toISOString(),
          data: {
            semesters: [semesterSchema.parse({ id: 'rs', name: 'Cloud Semester' })],
            settings: {
              theme: 'light',
              themeFromDevice: false,
              colorTheme: 'colorful',
              baseColorHue: 200,
              showCompleted: true,
              showWatchedRecordings: false,
            },
            gradeGoal: { target: null, priorPoints: 0, priorAverage: 0 },
            lastModified: NOW.toISOString(),
          },
        },
      ],
    }
    getBackend()!.emitRemote(buildCloudRecord(remotePayload, 'other-client', 'w-remote', NOW))

    expect(session.appStore.getState().data.semesters[0]!.name).toBe('Cloud Semester')
  })

  it('tears down the engine and clears the user on sign-out', async () => {
    const { controller } = setup()
    await controller.signIn()
    await controller.signOut()
    expect(controller.store.getState().userEmail).toBeNull()
    expect(controller.store.getState().status).toBe('idle')
  })

  it('does not re-push after applying a genuine remote update (no echo loop)', async () => {
    vi.useFakeTimers()
    const { controller, session, getBackend } = setup()
    await controller.signIn()
    const activeId = session.profilesStore.getState().activeProfileId
    const backend = getBackend()!
    backend.saved.length = 0

    const remotePayload: CloudPayload = {
      activeProfileId: activeId,
      profiles: [
        {
          id: activeId,
          name: 'Cloud',
          lastModified: NOW.toISOString(),
          data: appDataSchema.parse({
            semesters: [{ id: 'rs', name: 'Cloud Semester' }],
            settings: {},
            lastModified: NOW.toISOString(),
          }),
        },
      ],
    }
    backend.emitRemote(buildCloudRecord(remotePayload, 'other-client', 'w-remote', NOW))

    // Applying the remote refreshes the session; that must NOT loop back into a push.
    await vi.advanceTimersByTimeAsync(1000)
    expect(backend.saved).toHaveLength(0)
    expect(session.appStore.getState().data.semesters[0]!.name).toBe('Cloud Semester')
  })

  it('keeps the data of two accounts on one browser apart', async () => {
    const { controller, session, emitUser, getBackends } = setup()
    const names = () => session.appStore.getState().data.semesters.map((s) => s.name)
    const synced = () => vi.waitFor(() => expect(controller.store.getState().status).toBe('synced'))

    session.appStore.getState().addSemester('A’s semester')
    emitUser({ uid: 'A', email: 'a@technion.ac.il' })
    await synced()
    emitUser(null)
    session.appStore.getState().addSemester('A’s offline semester')

    emitUser({ uid: 'B', email: 'b@technion.ac.il' })
    await synced()
    expect(names()).toEqual([])
    expect(controller.store.getState().accountSwitched).toBe(true)
    session.appStore.getState().addSemester('B’s semester')
    await controller.flush()
    expect(JSON.stringify(getBackends()[1]!.saved)).not.toContain('A’s')

    emitUser(null)
    emitUser({ uid: 'A', email: 'a@technion.ac.il' })
    await synced()
    expect(names()).toEqual(['A’s semester', 'A’s offline semester'])
    expect(JSON.stringify(getBackends()[2]!.saved)).not.toContain('B’s')
  })

  it('never lists a profile without its data, which another tab would take as empty', async () => {
    const { controller, session, storage, emitUser } = setup()
    const bare: string[] = []
    const watch = <A extends unknown[]>(write: (...args: A) => void) =>
      function (...args: A) {
        write(...args)
        for (const { id } of loadProfiles(storage)) {
          if (storage.getItem(profileKey(id)) === null) bare.push(`${String(args[0])} (${id})`)
        }
      }
    storage.setItem = watch(storage.setItem)
    storage.removeItem = watch(storage.removeItem)
    const synced = () => vi.waitFor(() => expect(controller.store.getState().status).toBe('synced'))

    for (const uid of ['A', 'B', 'A', 'B']) {
      emitUser({ uid, email: `${uid}@technion.ac.il` })
      await synced()
      session.createProfile(`Second ${uid}`)
      await controller.flush()
      emitUser(null)
    }
    for (const { id } of session.profilesStore.getState().profiles) session.deleteProfile(id)
    expect(bare).toEqual([])
  })

  it('does not sync when there is no room to keep two accounts apart', async () => {
    const { controller, storage, emitUser, getBackends } = setup()
    emitUser({ uid: 'A', email: 'a@technion.ac.il' })
    await vi.waitFor(() => expect(controller.store.getState().status).toBe('synced'))
    storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    emitUser({ uid: 'B', email: 'b@technion.ac.il' })
    expect(controller.store.getState().status).toBe('error')
    expect(getBackends()).toHaveLength(1)
  })

  it('surfaces a failed engine start as error status without throwing', async () => {
    const storage = createMemoryStorage()
    const session = createSession({ storage, now: () => NOW })
    const { auth } = makeFakeAuth()
    const controller = createSyncController({
      session,
      storage,
      clientId: 'c',
      auth,
      now: () => NOW,
      delayFn: async () => {},
      createBackend: () => {
        const b = createFakeBackend()
        b.load = () => Promise.reject(new Error('load failed'))
        return b
      },
    })

    await expect(controller.signIn()).resolves.toBeUndefined()
    expect(controller.store.getState().status).toBe('error')
  })

  it('does not leak account A’s engine when switching directly to account B', async () => {
    const { controller, session, emitUser, getBackends } = setup()

    emitUser({ uid: 'A', email: 'a@technion.ac.il' })
    await vi.waitFor(() => expect(controller.store.getState().status).toBe('synced'))
    const backendA = getBackends()[0]!

    // Switch straight to B with no intervening sign-out.
    emitUser({ uid: 'B', email: 'b@technion.ac.il' })
    await vi.waitFor(() => expect(controller.store.getState().userEmail).toBe('b@technion.ac.il'))
    await vi.waitFor(() => expect(controller.store.getState().status).toBe('synced'))
    const backends = getBackends()
    expect(backends).toHaveLength(2)
    const backendB = backends[1]!

    // A local change + flush now reaches ONLY B's engine; A's was torn down first.
    backendA.saved.length = 0
    backendB.saved.length = 0
    session.appStore.getState().addSemester('Spring 2026')
    controller.notifyLocalChange()
    await controller.flush()
    expect(backendB.saved.length).toBeGreaterThanOrEqual(1)
    expect(backendA.saved).toHaveLength(0)
  })
})
