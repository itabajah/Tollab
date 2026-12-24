import { createSession } from './session'
import { createSyncController, type SyncController } from './syncController'
import { createFakeBackend, type FakeBackend } from '@/services/sync/fakeBackend'
import { buildCloudRecord, readCloudRecord } from '@/services/sync/protocol'
import type { AuthUser } from '@/services/firebase/auth'

/**
 * Two tabs of one browser while one of them switches to another account. A tab sees
 * its own changes to storage at once, and those of the other tab one key at a time,
 * so the second tab is stopped after each of them and made to do something there.
 */
let clock = Date.parse('2026-07-04T12:00:00Z')
const now = () => new Date((clock += 1000))

type Change = [key: string, value: string | null]
interface View {
  seen: Map<string, string>
  inbox: Change[]
}

function browser(clouds: Record<string, FakeBackend>) {
  const saved = new Map<string, string>()
  const views: View[] = []
  const put = (map: Map<string, string>, [key, value]: Change) => {
    if (value === null) map.delete(key)
    else map.set(key, value)
  }

  const openTab = () => {
    const view: View = { seen: new Map(saved), inbox: [] }
    views.push(view)
    const get = (key: string) => view.seen.get(key) ?? null
    const write = (change: Change) => {
      if (get(change[0]) === change[1]) return
      put(view.seen, change)
      put(saved, change)
      view.inbox = view.inbox.filter(([key]) => key !== change[0])
      for (const other of views) if (other !== view) other.inbox.push(change)
    }
    const storage = {
      getItem: get,
      setItem: (key: string, value: string) => write([key, value]),
      removeItem: (key: string) => write([key, null]),
    }

    let user: AuthUser | null = null
    const listeners = new Set<(user: AuthUser | null) => void>()
    let controller: SyncController | null = null
    const session = createSession({
      storage,
      now,
      onDirty: () => controller?.notifyLocalChange(),
    })
    controller = createSyncController({
      session,
      storage,
      clientId: 'browser',
      auth: {
        currentUser: () => user,
        onChange: (listener) => {
          listeners.add(listener)
          listener(user)
          return () => listeners.delete(listener)
        },
        signIn: async () => {},
        signOut: async () => {},
      },
      now,
      delayFn: async () => {},
      createBackend: (uid) => clouds[uid]!,
    })
    return {
      controller,
      session,
      add: (semester: string) => session.appStore.getState().addSemester(semester),
      semesters: () => session.appStore.getState().data.semesters.map((s) => s.name),
      waiting: () => view.inbox.length,
      /** Sees the next change that the other tab made. */
      see: () => {
        const change = view.inbox.shift()
        if (change === undefined) return false
        if (get(change[0]) !== change[1]) {
          put(view.seen, change)
          session.syncFromOtherTab()
        }
        return true
      },
      signedIn: (uid: string | null) => {
        user = uid === null ? null : { uid, email: `${uid}@example.com` }
        listeners.forEach((listener) => listener(user))
      },
      close: () => {
        session.dispose()
        controller.dispose()
      },
    }
  }
  return { openTab }
}

type Tab = ReturnType<ReturnType<typeof browser>['openTab']>

async function readCloud(cloud: FakeBackend) {
  const read = readCloudRecord(await cloud.load())
  if (read.status !== 'ok') throw new Error(`The cloud copy is ${read.status}`)
  return read.record
}

const semestersIn = async (cloud: FakeBackend) =>
  (await readCloud(cloud)).payload.profiles.flatMap((p) => p.data!.semesters.map((s) => s.name))

const DURING: Record<string, (tab: Tab, cloud: FakeBackend) => unknown> = {
  'nothing happens': () => {},
  'something was just entered': (tab) => tab.add('B2'),
  'something is saved': (tab) => {
    tab.add('B2')
    tab.session.flush()
  },
  'something is sent to the cloud': (tab) => {
    tab.add('B2')
    void tab.controller.flush()
  },
  'something arrives from another device': async (_, cloud) => {
    const { payload, writeId } = await readCloud(cloud)
    payload.profiles[0]!.data!.semesters[0]!.name = 'B1 renamed'
    payload.profiles[0]!.data!.lastModified = now().toISOString()
    cloud.emitRemote(buildCloudRecord(payload, 'phone', 'phone-write', now(), writeId))
  },
  'it finds out about the other account': (tab) => tab.signedIn('A'),
}

describe('switching accounts with a second tab open', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe.each(['an account that was here before', 'a new account'])('to %s', (kind) => {
    const isNew = kind === 'a new account'

    it.each(Object.keys(DURING))('keeps them apart when %s in the second tab', async (what) => {
      for (let seen = 0; ; seen++) {
        const clouds = { A: createFakeBackend(), B: createFakeBackend() }
        const { openTab } = browser(clouds)
        const [first, second] = [openTab(), openTab()]
        const settle = async () => {
          for (let i = 0; i < 5; i++) {
            while (first.see() || second.see());
            await vi.advanceTimersByTimeAsync(1000)
          }
        }
        const switchTo = async (uid: string) => {
          first.signedIn(uid)
          while (second.see());
          second.signedIn(uid)
          await settle()
        }

        if (!isNew) {
          await switchTo('A')
          first.add('A1')
          await settle()
          // This one never reaches the cloud, so only this browser has it.
          const { update } = clouds.A
          clouds.A.update = () => Promise.reject(new Error('offline'))
          first.add('A2')
          await settle()
          first.signedIn(null)
          second.signedIn(null)
          clouds.A.update = update
        }
        await switchTo('B')
        first.add('B1')
        await settle()

        first.signedIn('A')
        const changes = second.waiting()
        for (let i = 0; i < seen; i++) second.see()
        // Once it shows the other account, what is entered belongs there.
        const done = !second.semesters().includes('B1')
        if (!done) await DURING[what]!(second, clouds.B)
        while (second.see() || first.see());
        second.signedIn('A')
        await settle()

        const moment = `after ${seen} of ${changes} changes`
        const ofA = isNew ? [] : ['A1', 'A2']
        expect(first.semesters(), moment).toEqual(ofA)
        expect(second.semesters(), moment).toEqual(ofA)
        expect(await semestersIn(clouds.A), moment).toEqual(ofA)

        await switchTo('B')
        const ofB = await semestersIn(clouds.B)
        expect(ofB.join(), moment).toMatch(/^B1( renamed)?(,B2)?$/)
        expect(first.semesters(), moment).toEqual(ofB)
        expect(second.semesters(), moment).toEqual(ofB)
        first.close()
        second.close()
        if (done) break
      }
    })
  })
})
