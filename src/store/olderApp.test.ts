import { device, now } from './__fixtures__/devices'
import { createSession } from './session'
import { createFakeBackend, type FakeBackend } from '@/services/sync/fakeBackend'
import { createMemoryStorage, type StorageLike } from '@/services/storage/localStore'
import { profileKey, STORAGE_KEYS } from '@/services/storage/keys'
import { appDataSchema, courseSchema, type AppData } from '@/domain/model'

/**
 * The first published version of Tollab, still open in a tab or on another
 * device. It keeps its own copy in memory, saves it whole, and leaves out the
 * fields it doesn't know.
 */
function olderApp(id: string, seen: AppData) {
  let data = structuredClone(seen)
  const saved = () => ({
    lastModified: data.lastModified,
    settings: { theme: data.settings.theme },
    semesters: data.semesters.map(({ id, name, courses }) => ({
      id,
      name,
      courses: courses.map((course) => ({
        ...course,
        midterms: undefined,
        gradeType: undefined,
        homeworkGroups: undefined,
        homeworkMinExam: undefined,
        exams: { moedA: course.exams.moedA, moedB: course.exams.moedB },
        schedule: course.schedule.map(({ day, start, end }) => ({ day, start, end })),
        homework: course.homework.map((hw) => ({
          ...hw,
          dueTime: undefined,
          groupId: undefined,
          mark: undefined,
        })),
      })),
    })),
  })
  let writes = 0
  return {
    note(text: string) {
      data = { ...data, lastModified: now().toISOString() }
      data.semesters[0]!.courses[0]!.notes = text
    },
    saveIn: (storage: StorageLike) =>
      storage.setItem(profileKey(id), JSON.stringify({ v: 3, savedAt: '', data: saved() })),
    /** It overwrites the cloud without looking, also when it is only hidden. */
    saveTo: (cloud: FakeBackend, clientId = 'older') =>
      cloud.emitRemote({
        v: 3,
        updatedAt: now().toISOString(),
        clientId,
        writeId: `older-${++writes}`,
        payload: {
          activeProfileId: id,
          profiles: [
            { id, name: 'Default Profile', lastModified: data.lastModified, data: saved() },
          ],
        },
      }),
  }
}

type Device = ReturnType<typeof device>
const dataOf = (d: Pick<Device, 'session'>) => d.session.appStore.getState().data
const course = (d: Pick<Device, 'session'>) => dataOf(d).semesters[0]!.courses[0]!
const titles = (d: Pick<Device, 'session'>) =>
  course(d)
    .homework.map((h) => h.title)
    .sort()
const settle = () => vi.advanceTimersByTimeAsync(3000)

function addBasics(d: Device) {
  const store = d.session.appStore.getState()
  store.addSemester('Winter 2026-2027')
  store.addCourse(courseSchema.parse({ id: 'c1', name: 'Algo', color: 'red' }))
  store.addHomework('c1', 'Wet 1', '2027-01-05')
}

/** Everything the older app has no field for. */
function addDetails(d: Device) {
  const store = d.session.appStore.getState()
  store.updateCourse('c1', (c) => {
    Object.assign(
      c,
      courseSchema.parse({
        ...c,
        gradeType: 'passFail',
        midterms: [{ id: 'm1', date: '2027-01-10' }],
        exams: { moedA: '2027-02-01', moedAStart: '09:00', moedAEnd: '12:00' },
        schedule: [
          { id: 'k1', day: 1, start: '10:00', end: '12:00', type: 'lecture', room: 'Taub 2' },
        ],
        homeworkGroups: [{ id: 'g1', name: 'Wet', total: 6, required: 5, weight: 10 }],
        homeworkMinExam: 55,
        homework: c.homework.map((hw) => ({ ...hw, dueTime: '14:00', groupId: 'g1', mark: 92 })),
      }),
    )
  })
  store.updateGradeGoal({ target: 90 })
  const { id } = dataOf(d).semesters[0]!
  store.updateStudyPlan(id, {
    hours: { 'c1:A': 40 },
    sessions: [{ id: 's1', examId: 'c1:A', date: '2027-01-20', hours: 3, done: true }],
  })
  store.updateSemesterDates(id, { startDate: '2026-10-20', endDate: '2027-01-25' })
}

const details = (data: AppData) => {
  const semester = data.semesters[0]!
  const { gradeType, midterms, exams, schedule, homework, homeworkGroups, homeworkMinExam } =
    semester.courses[0]!
  const { dueTime, groupId, mark } = homework.find((h) => h.title === 'Wet 1')!
  return {
    goal: data.gradeGoal,
    plan: semester.studyPlan,
    dates: [semester.startDate, semester.endDate],
    ...{ gradeType, midterms, exams, schedule, homeworkGroups, homeworkMinExam },
    ...{ dueTime, groupId, mark },
  }
}
const cloudData = async (cloud: FakeBackend) =>
  appDataSchema.parse(
    ((await cloud.load()) as { payload: { profiles: { data: unknown }[] } }).payload.profiles[0]!
      .data,
  )

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('next to an older app in the same browser, signed out', () => {
  async function setUp() {
    const tab = device('pc', createFakeBackend())
    addBasics(tab)
    const older = olderApp(tab.firstProfile, dataOf(tab))
    addDetails(tab)
    tab.session.appStore.getState().addHomework('c1', 'Wet 2', '2027-01-08')
    await settle()
    return { tab, older, full: details(dataOf(tab)) }
  }

  it('keeps details, new homework and the older app’s edit in an open tab', async () => {
    const { tab, older, full } = await setUp()
    older.note('from the old tab')
    older.saveIn(tab.storage)
    tab.session.syncFromOtherTab()
    expect(details(dataOf(tab))).toEqual(full)
    expect(titles(tab)).toEqual(['Wet 1', 'Wet 2'])
    expect(course(tab).notes).toBe('from the old tab')
  })

  it('keeps them when it opens later, also after more old edits', async () => {
    const { tab, older, full } = await setUp()
    tab.close()
    for (const text of ['one', 'two']) {
      older.note(text)
      older.saveIn(tab.storage)
    }
    const session = createSession({ storage: tab.storage, now })
    expect(details(dataOf({ session }))).toEqual(full)
    expect(titles({ session })).toEqual(['Wet 1', 'Wet 2'])
    expect(course({ session }).notes).toBe('two')
  })

  it('still saves when there is no room for the second copy', async () => {
    const { tab } = await setUp()
    const set = tab.storage.setItem.bind(tab.storage)
    const key = profileKey(tab.firstProfile)
    // Room for one copy only.
    tab.storage.setItem = (name, value) => {
      const other = name === key ? STORAGE_KEYS.LAST_SAVED : key
      if ([key, STORAGE_KEYS.LAST_SAVED].includes(name as never) && tab.storage.getItem(other)) {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      set(name, value)
    }
    tab.session.appStore.getState().addHomework('c1', 'Wet 3', '2027-01-09')
    expect(tab.session.flush()).toBe(true)
    expect(tab.storage.getItem(STORAGE_KEYS.LAST_SAVED)).toBeNull()
    expect(titles({ session: createSession({ storage: tab.storage, now }) })).toContain('Wet 3')
  })

  it('leaves no copy of a deleted profile', async () => {
    const { tab } = await setUp()
    tab.session.deleteProfile(tab.firstProfile)
    expect(tab.storage.getItem(STORAGE_KEYS.LAST_SAVED)).not.toContain('Wet 1')
  })
})

describe('next to an older app on the same account', () => {
  async function setUp() {
    const cloud = createFakeBackend()
    const phone = device('phone', cloud)
    addBasics(phone)
    const before = structuredClone(dataOf(phone))
    const older = olderApp(phone.firstProfile, before)
    addDetails(phone)
    await phone.controller.signIn()
    await settle()
    return { cloud, phone, older, before, full: details(dataOf(phone)) }
  }
  const open = async (name: string, cloud: FakeBackend, storage?: StorageLike) => {
    const opened = device(name, cloud, storage)
    await opened.controller.signIn()
    await settle()
    return opened
  }

  it('keeps the details when a device with old data gets the new version', async () => {
    const { cloud, phone, older, full } = await setUp()
    const storage = createMemoryStorage()
    storage.setItem(
      STORAGE_KEYS.PROFILES,
      JSON.stringify([{ id: phone.firstProfile, name: 'Default Profile' }]),
    )
    storage.setItem(STORAGE_KEYS.ACTIVE, phone.firstProfile)
    older.saveIn(storage)
    const laptop = await open('laptop', cloud, storage)
    for (const d of [phone, laptop]) expect(details(dataOf(d))).toEqual(full)
    expect(details(await cloudData(cloud))).toEqual(full)
  })

  it('ignores a device that comes back with stale data', async () => {
    const { cloud, phone, older, full } = await setUp()
    phone.session.appStore.getState().updateCourse('c1', (c) => {
      c.grade = '95'
      c.homework[0]!.completed = true
    })
    await settle()
    older.saveTo(cloud)
    await settle()
    expect(course(phone)).toMatchObject({ grade: '95' })
    expect(course(phone).homework[0]!.completed).toBe(true)
    expect(details(await cloudData(cloud))).toEqual(full)
  })

  it.each([1, 2])(
    'brings details back through a device that never had them (%i writes)',
    async (n) => {
      const { cloud, phone, older, full } = await setUp()
      phone.close()
      for (let i = 0; i < n; i++) {
        older.note(`old edit ${i}`)
        older.saveTo(cloud)
      }
      const tablet = await open('tablet', cloud)
      tablet.session.appStore.getState().addHomework('c1', 'Wet 2', '2027-01-09')
      await settle()
      const reopened = await open('phone', cloud, phone.storage)
      for (const d of [reopened, tablet]) {
        expect(details(dataOf(d))).toEqual(full)
        expect(titles(d)).toEqual(['Wet 1', 'Wet 2'])
        expect(course(d).notes).toBe(`old edit ${n - 1}`)
      }
    },
  )

  it('still carries deletions over after an older app wrote', async () => {
    const { cloud, phone, older } = await setUp()
    older.note('old edit')
    older.saveTo(cloud)
    await settle()
    const tablet = await open('tablet', cloud)
    phone.session.appStore.getState().updateCourse('c1', (c) => {
      c.midterms = []
      c.homework = []
    })
    await settle()
    tablet.session.appStore.getState().addHomework('c1', 'Wet 2', '2027-01-09')
    await settle()
    for (const d of [phone, tablet]) {
      expect(titles(d)).toEqual(['Wet 2'])
      expect(course(d).midterms).toEqual([])
    }
  })

  it('repairs what an old tab of the same browser sent to the cloud', async () => {
    const { cloud, phone, older, full } = await setUp()
    older.saveTo(cloud, 'phone')
    await settle()
    expect(details(await cloudData(cloud))).toEqual(full)
    expect(phone.controller.store.getState().status).toBe('synced')
  })
})
