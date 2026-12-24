import { device, now } from './__fixtures__/devices'
import type { Session } from './session'
import { createFakeBackend } from '@/services/sync/fakeBackend'
import { buildCloudRecord } from '@/services/sync/protocol'
import { accountStashKey, profileKey, STORAGE_KEYS, syncBaseKey } from '@/services/storage/keys'
import { createClass } from '@/domain/course'
import { courseSchema, examDatesSchema } from '@/domain/model'
import { applyImport } from '@/services/importers/applyImport'

const semesters = (s: Session) => s.appStore.getState().data.semesters.map((x) => x.name)
const profiles = (s: Session) => s.profilesStore.getState().profiles.map((p) => p.name)
const homework = (s: Session) =>
  s.appStore
    .getState()
    .data.semesters[0]!.courses[0]!.homework.map((h) => h.title)
    .sort()
/** Lets every debounce and pending promise finish. */
const settle = () => vi.advanceTimersByTimeAsync(3000)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function twoSyncedDevices() {
  const cloud = createFakeBackend()
  const laptop = device('laptop', cloud)
  laptop.session.appStore.getState().addSemester('Spring 2026')
  laptop.session.appStore
    .getState()
    .addCourse(courseSchema.parse({ id: 'c1', name: 'Algo', color: 'hsl(0, 45%, 50%)' }))
  await laptop.controller.signIn()
  const phone = device('phone', cloud)
  await phone.controller.signIn()
  await settle()
  return { cloud, laptop, phone }
}

describe('sync between devices', () => {
  it('syncs a new user who signs in before creating a semester', async () => {
    const cloud = createFakeBackend()
    const laptop = device('laptop', cloud)
    await laptop.controller.signIn()
    expect(profiles(laptop.session)).toEqual(['Default Profile'])
    laptop.session.appStore.getState().addSemester('Spring 2026')
    await settle()
    laptop.close()

    // Still there after a reload, and on another device.
    expect(semesters(device('laptop', cloud, laptop.storage).session)).toEqual(['Spring 2026'])
    const phone = device('phone', cloud)
    await phone.controller.signIn()
    expect(semesters(phone.session)).toEqual(['Spring 2026'])
    expect(profiles(phone.session)).toEqual(['Default Profile'])
  })

  it('keeps edits made on two offline devices', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    laptop.goOffline()
    phone.goOffline()
    laptop.session.appStore.getState().addHomework('c1', 'From laptop', '')
    phone.session.appStore.getState().addHomework('c1', 'From phone', '')
    await settle()
    laptop.goOnline()
    await settle()
    phone.goOnline()
    await settle()
    const both = ['From laptop', 'From phone']
    expect(homework(laptop.session)).toEqual(both)
    expect(homework(phone.session)).toEqual(both)
  })

  it('keeps edits made on two devices that were closed while offline', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    for (const [d, title] of [
      [laptop, 'From laptop'],
      [phone, 'From phone'],
    ] as const) {
      d.goOffline()
      d.session.appStore.getState().addHomework('c1', title, '')
      d.close()
    }
    const reopened = [
      device('laptop', cloud, laptop.storage),
      device('phone', cloud, phone.storage),
    ]
    for (const d of reopened) {
      await d.controller.signIn()
      await settle()
    }
    for (const d of reopened) expect(homework(d.session)).toEqual(['From laptop', 'From phone'])
  })

  it('merges two writes that race each other', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    laptop.session.appStore.getState().addHomework('c1', 'From laptop', '')
    phone.session.appStore.getState().addHomework('c1', 'From phone', '')
    await settle()
    expect(homework(laptop.session)).toEqual(['From laptop', 'From phone'])
    expect(homework(phone.session)).toEqual(['From laptop', 'From phone'])
  })

  it('keeps an edit made while a write is under way', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    laptop.goOffline()
    laptop.session.appStore.getState().addHomework('c1', 'First', '')
    await settle() // its write now waits for the connection
    laptop.session.appStore.getState().addHomework('c1', 'Second', '')
    laptop.goOnline()
    await settle()
    expect(homework(laptop.session)).toEqual(['First', 'Second'])
    expect(homework(phone.session)).toEqual(['First', 'Second'])
  })

  it('carries deletions over: items, the last semester, and whole profiles', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    laptop.session.createProfile('Work')
    laptop.session.appStore.getState().addSemester('Winter 2026-2027')
    await settle()
    expect(profiles(phone.session)).toEqual(['Default Profile', 'Work'])

    const work = laptop.session.profilesStore.getState().activeProfileId
    phone.goOffline()
    laptop.session.deleteProfile(work)
    const semester = laptop.session.appStore.getState().data.semesters[0]!.id
    laptop.session.appStore.getState().deleteSemester(semester)
    await settle()
    phone.goOnline()
    await settle()
    for (const d of [laptop, phone]) {
      expect(profiles(d.session)).toEqual(['Default Profile'])
      expect(semesters(d.session)).toEqual([])
    }
  })

  it('replaces the only profile on every device when it is deleted', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    laptop.session.deleteProfile(laptop.session.profilesStore.getState().activeProfileId)
    await settle()
    expect(profiles(phone.session)).toEqual(['Default Profile'])
    expect(semesters(phone.session)).toEqual([])
    expect(semesters(laptop.session)).toEqual([])
  })

  it('keeps an empty profile created before sync connects', async () => {
    const { cloud } = await twoSyncedDevices()
    const tablet = device('tablet', cloud)
    tablet.session.createProfile('Second degree')
    await tablet.controller.signIn()
    await settle()
    expect(profiles(tablet.session).sort()).toEqual(['Default Profile', 'Second degree'])
  })

  it('survives an old app version writing an empty record', async () => {
    const { cloud, laptop } = await twoSyncedDevices()
    const blank: Record<string, unknown> = buildCloudRecord(
      {
        activeProfileId: 'z',
        profiles: [{ id: 'z', name: 'Default Profile', lastModified: null, data: null }],
      },
      'old-app',
      'w-old',
      now(),
    )
    delete blank.parentWriteId
    cloud.emitRemote(blank)
    await settle()
    expect(semesters(laptop.session)).toEqual(['Spring 2026'])
    const phone = device('phone-2', cloud)
    await phone.controller.signIn()
    expect(semesters(phone.session)).toEqual(['Spring 2026'])
  })

  it('keeps class details, exam times, due times and semester dates when an old app saves', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    const store = laptop.session.appStore.getState
    store().updateSemesterDates(store().data.semesters[0]!.id, {
      startDate: '2026-04-12',
      daysOff: ['2026-04-22'],
    })
    store().updateCourse('c1', (course) => {
      course.schedule = [
        createClass({ day: 1, start: '10:30', end: '12:30', type: 'lecture', room: 'Taub 2' }),
        createClass({ day: 2, start: '12:30', end: '13:30', type: 'tutorial' }),
      ]
      course.exams = examDatesSchema.parse({ moedA: '2026-07-20', moedAStart: '09:00' })
    })
    const wet = store().addHomework('c1', 'Wet 1', '2026-07-10', '14:00')!
    await settle()
    const full = store().data.semesters[0]!

    // What the app published before this version does: parse, drop what it
    // doesn't know, change something, and write it all back.
    const old = structuredClone(await cloud.load()) as ReturnType<typeof buildCloudRecord>
    const semester = old.payload.profiles[0]!.data!.semesters[0]!
    const course = semester.courses[0]!
    Object.assign(old, { dataVersion: undefined, parentWriteId: undefined, clientId: 'old-app' })
    Object.assign(old, { writeId: 'w-old' })
    // Every edit in the old app moves this. Without it, it only saved again.
    old.payload.profiles[0]!.lastModified = now().toISOString()
    old.payload.profiles[0]!.data!.lastModified = old.payload.profiles[0]!.lastModified
    Object.assign(semester, { startDate: undefined, daysOff: undefined })
    Object.assign(course, {
      points: '3',
      exams: { moedA: course.exams.moedA, moedB: '' },
      schedule: course.schedule.map(({ day, start, end }) => ({ day, start, end })),
      homework: course.homework.map(({ dueTime: _dropped, ...hw }) => hw),
    })
    cloud.emitRemote(JSON.parse(JSON.stringify(old)))
    await settle()

    for (const device of [laptop, phone]) {
      const seen = device.session.appStore.getState().data.semesters[0]!
      expect(seen).toEqual({ ...full, courses: [{ ...full.courses[0]!, points: '3' }] })
      expect(seen.courses[0]!.homework.find((h) => h.id === wet)!.dueTime).toBe('14:00')
    }
  })

  it('goes quiet once everything is in step', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    cloud.saved.length = 0
    laptop.session.appStore.getState().addHomework('c1', 'One', '')
    await settle()
    await settle()
    await phone.controller.flush()
    expect(cloud.saved).toHaveLength(1)
    expect(phone.controller.store.getState().status).toBe('synced')
  })

  it('keeps an unsaved edit when storage is full and a remote change arrives', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    const realSet = phone.storage.setItem.bind(phone.storage)
    phone.storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    phone.session.appStore.getState().addHomework('c1', 'Unsaved', '')
    laptop.session.appStore.getState().addHomework('c1', 'From laptop', '')
    await settle()
    expect(homework(phone.session)).toContain('Unsaved')

    phone.storage.setItem = realSet
    phone.session.appStore.getState().addHomework('c1', 'Later', '')
    await settle()
    const all = ['From laptop', 'Later', 'Unsaved']
    expect(homework(phone.session)).toEqual(all)
    expect(homework(laptop.session)).toEqual(all)
  })

  it('restores damaged local data from the cloud instead of deleting it there', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    laptop.close()
    const id = laptop.session.profilesStore.getState().activeProfileId
    laptop.storage.setItem(profileKey(id), '{oops')
    const reopened = device('laptop', cloud, laptop.storage)
    reopened.session.appStore.getState().addSemester('Winter 2026-2027')
    await reopened.controller.signIn()
    await settle()
    expect(semesters(reopened.session).sort()).toEqual(['Spring 2026', 'Winter 2026-2027'])
    expect(semesters(phone.session).sort()).toEqual(['Spring 2026', 'Winter 2026-2027'])
  })

  it('restores missing local data from the cloud instead of deleting it there', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    laptop.close()
    laptop.storage.removeItem(profileKey(phone.session.profilesStore.getState().activeProfileId))
    const reopened = device('laptop', cloud, laptop.storage)
    await reopened.controller.signIn()
    await settle()
    expect(semesters(reopened.session)).toEqual(['Spring 2026'])
    expect(semesters(phone.session)).toEqual(['Spring 2026'])
  })

  it('can sign out and remove the data after a profile lost its contents everywhere', async () => {
    const { cloud, laptop, phone } = await twoSyncedDevices()
    phone.close()
    laptop.session.createProfile('Lost')
    await settle()
    laptop.close()
    const lost = laptop.session.profilesStore.getState().activeProfileId
    laptop.storage.removeItem(profileKey(lost))
    const record = JSON.parse(JSON.stringify(await cloud.load())) as {
      payload: { profiles: Array<{ id: string }> }
    }
    record.payload.profiles = record.payload.profiles.filter((p) => p.id !== lost)
    cloud.setStored(record)

    const reopened = device('laptop', cloud, laptop.storage)
    await reopened.controller.signIn()
    await settle()
    expect(await reopened.controller.signOutAndForget()).toBe('removed')
  })

  it('deletes everywhere what was added and deleted again while offline', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    const add = (d: typeof laptop, title: string) =>
      d.session.appStore.getState().addHomework('c1', title, '')
    laptop.goOffline()
    add(laptop, 'Mistake')
    await settle()
    add(phone, 'From phone')
    await settle()

    // The first edit is still on its way out when this one is made.
    const mistake = laptop.session.appStore
      .getState()
      .data.semesters[0]!.courses[0]!.homework.find((h) => h.title === 'Mistake')!
    laptop.session.appStore.getState().removeHomework('c1', mistake.id)
    await settle()
    laptop.goOnline()
    await settle()
    expect(homework(laptop.session)).toEqual(['From phone'])
    expect(homework(phone.session)).toEqual(['From phone'])
  })

  it('ends up with one of each class when both import the same schedule offline', async () => {
    const { laptop, phone } = await twoSyncedDevices()
    const lesson = { start: '10:30', end: '12:30', title: '', room: 'Taub 2', lecturer: '' }
    const imported = {
      name: 'Spring 2026',
      term: '2025-201',
      dates: null,
      datesAreOfficial: false,
      courses: [
        {
          key: '|Algo',
          name: 'Algo',
          number: '',
          classes: [
            { ...lesson, day: 0, type: 'lecture' as const, number: '10' },
            { ...lesson, day: 2, type: 'tutorial' as const, number: '11' },
          ],
          exams: examDatesSchema.parse({}),
          isCourse: true,
          matches: [],
        },
      ],
    }
    for (const d of [laptop, phone]) {
      d.goOffline()
      const { activeProfileId } = d.session.profilesStore.getState()
      d.session.updateProfile(activeProfileId, (data) => applyImport(data, imported).data)
    }
    await settle()
    for (const d of [laptop, phone]) {
      d.goOnline()
      await settle()
    }
    for (const d of [laptop, phone]) {
      const { semesters } = d.session.appStore.getState().data
      expect(semesters).toHaveLength(1)
      expect(semesters[0]!.courses[0]!.schedule.map((c) => c.id)).toEqual([
        'lecture-10',
        'tutorial-11',
      ])
    }
  })

  describe('disconnecting and removing the data from this computer', () => {
    /** Every trace of `text` in what the app stored. */
    const stored = (d: ReturnType<typeof device>, text: string) =>
      [
        ...Object.values(STORAGE_KEYS),
        profileKey(d.firstProfile),
        syncBaseKey('u1'),
        accountStashKey('u1'),
      ].filter((key) => d.storage.getItem(key)?.includes(text))

    async function signedIn() {
      const cloud = createFakeBackend()
      const laptop = device('laptop', cloud)
      laptop.session.appStore.getState().addSemester('Spring 2026')
      await laptop.controller.signIn()
      await settle()
      return { cloud, laptop }
    }

    it('empties this browser, and the data comes back on the next sign-in', async () => {
      const { cloud, laptop } = await signedIn()
      expect(stored(laptop, 'Spring 2026')).not.toEqual([])
      expect(await laptop.controller.signOutAndForget()).toBe('removed')
      expect(semesters(laptop.session)).toEqual([])
      expect(stored(laptop, 'Spring 2026')).toEqual([])
      await settle()
      expect(JSON.stringify(await cloud.load())).toContain('Spring 2026')

      await laptop.controller.signIn()
      await settle()
      expect(semesters(laptop.session)).toEqual(['Spring 2026'])
    })

    it('keeps what the next person enters out of the account', async () => {
      const { cloud, laptop } = await signedIn()
      await laptop.controller.signOutAndForget()
      laptop.session.appStore.getState().addSemester('Winter 2030')
      await settle()
      expect(JSON.stringify(await cloud.load())).not.toContain('Winter 2030')
    })

    it('sends an edit made just before it to the cloud first', async () => {
      const { cloud, laptop } = await signedIn()
      laptop.session.appStore.getState().addSemester('Summer 2026')
      expect(await laptop.controller.signOutAndForget()).toBe('removed')
      expect(JSON.stringify(await cloud.load())).toContain('Summer 2026')
    })

    it('removes nothing without a connection', async () => {
      const { laptop } = await signedIn()
      laptop.goOffline()
      laptop.session.appStore.getState().addSemester('Summer 2026')
      const result = laptop.controller.signOutAndForget()
      await vi.advanceTimersByTimeAsync(20_000)
      expect(await result).toBe('notSynced')
      expect(laptop.controller.store.getState().userEmail).not.toBeNull()
      expect(semesters(laptop.session)).toContain('Summer 2026')
      laptop.goOnline()
    })

    it('removes nothing when the cloud can’t be read, or an edit can’t be saved', async () => {
      const { cloud, laptop } = await signedIn()
      cloud.failNextLoads(1)
      expect(await laptop.controller.signOutAndForget()).toBe('notSynced')

      const realSet = laptop.storage.setItem.bind(laptop.storage)
      laptop.storage.setItem = () => {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      laptop.session.appStore.getState().addSemester('Summer 2026')
      expect(await laptop.controller.signOutAndForget()).toBe('notSynced')
      laptop.storage.setItem = realSet
      expect(semesters(laptop.session).sort()).toEqual(['Spring 2026', 'Summer 2026'])
    })

    it('keeps the data when it changes while signing out', async () => {
      const { laptop } = await signedIn()
      laptop.beforeSignOut(() => laptop.session.appStore.getState().addSemester('Summer 2026'))
      expect(await laptop.controller.signOutAndForget()).toBe('kept')
      expect(semesters(laptop.session)).toContain('Summer 2026')
    })

    it('does not throw away a study session that is being timed', async () => {
      const { laptop } = await signedIn()
      laptop.session.studyTimer.getState().start({
        profileId: laptop.firstProfile,
        semesterId: laptop.session.appStore.getState().data.semesters[0]!.id,
        session: { id: 'x', examId: 'e', date: '2026-07-04', hours: 1 },
      })
      expect(await laptop.controller.signOutAndForget()).toBe('timing')
      expect(semesters(laptop.session)).toEqual(['Spring 2026'])
    })

    it.each([
      ['another account', () => ({ profileId: 'gone', semesterId: 's' })],
      [
        'a deleted semester',
        (d: ReturnType<typeof device>) => ({ profileId: d.firstProfile, semesterId: 'gone' }),
      ],
    ])('doesn’t wait for a study session of %s, which nobody can stop', async (_, target) => {
      const { laptop } = await twoSyncedDevices()
      const session = { id: 'x', examId: 'e', date: '2026-07-04', hours: 1 }
      laptop.session.studyTimer.getState().start({ ...target(laptop), session })
      expect(await laptop.controller.signOutAndForget()).toBe('removed')
    })
  })
})
