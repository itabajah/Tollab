import { createSession } from './session'
import { createCourse, type CourseInput } from '@/domain/course'
import { createMemoryStorage, loadProfileData } from '@/services/storage/localStore'

const INPUT: CourseInput = {
  name: 'אלגוריתמים 1',
  number: '02340247',
  points: '3',
  lecturer: '',
  faculty: '',
  location: '',
  grade: '',
  syllabus: '',
  notes: '',
  hue: 200,
  exams: { moedA: '2027-02-05', moedB: '' },
  schedule: [{ day: 0, start: '10:30', end: '12:30' }],
}

function setup() {
  const storage = createMemoryStorage()
  let clock = Date.parse('2026-12-23T10:00:00Z')
  const onDirty = vi.fn()
  const session = createSession({ storage, onDirty, now: () => new Date((clock += 1000)) })
  const store = session.appStore
  const semesterId = store.getState().addSemester('Winter 2026-2027')
  const courses = ['A', 'B', 'C'].map((name) => createCourse({ ...INPUT, name }, 'colorful'))
  courses.forEach((c) => store.getState().addCourse(c))
  const ids = courses.map((c) => c.id)
  const semester = () => store.getState().data.semesters.find((s) => s.id === semesterId)
  const course = (id: string) => semester()!.courses.find((c) => c.id === id)!
  return { storage, session, store, semesterId, semester, course, ids, onDirty }
}

describe('undoable edits', () => {
  it('brings a deleted course back in its old place, with its contents', () => {
    const { session, store, semester, ids } = setup()
    store.getState().addHomework(ids[1]!, 'גיליון 1', '2027-01-01')
    const before = semester()!.courses
    const undo = session.undoable(() => store.getState().removeCourse(ids[1]!))
    expect(semester()!.courses).toHaveLength(2)
    expect(undo()).toBe(true)
    expect(semester()!.courses).toEqual(before)
  })

  it('keeps edits made after the one being undone', () => {
    const { session, store, course, ids } = setup()
    const id = store.getState().addHomework(ids[0]!, 'גיליון 1', '2027-01-01')!
    const undo = session.undoable(() => store.getState().removeHomework(ids[0]!, id))
    store.getState().addHomework(ids[0]!, 'גיליון 2', '2027-01-08')
    store.getState().updateSettings({ theme: 'dark' })
    expect(undo()).toBe(true)
    expect(course(ids[0]!).homework.map((h) => h.title)).toEqual(['גיליון 1', 'גיליון 2'])
    expect(store.getState().data.settings.theme).toBe('dark')
  })

  it('restores a deleted semester and selects it again', () => {
    const { session, store, semesterId } = setup()
    store.getState().addSemester('Spring 2027')
    store.getState().selectSemester(semesterId)
    const undo = session.undoable(() => store.getState().deleteSemester(semesterId))
    expect(store.getState().currentSemesterId).not.toBe(semesterId)
    undo()
    expect(store.getState().currentSemesterId).toBe(semesterId)
  })

  it('saves and syncs the undo as a new change', () => {
    const { session, store, storage, ids, onDirty } = setup()
    const undo = session.undoable(() => store.getState().removeCourse(ids[0]!))
    const deletedAt = store.getState().data.lastModified
    onDirty.mockClear()
    undo()
    session.flush()
    const saved = loadProfileData(storage, session.profilesStore.getState().activeProfileId)!
    expect(saved.semesters[0]!.courses).toHaveLength(3)
    expect(saved.lastModified > deletedAt).toBe(true)
    expect(onDirty).toHaveBeenCalled()
  })

  it('leaves a value alone that was changed again since', () => {
    const { session, store } = setup()
    const undo = session.undoable(() => store.getState().updateSettings({ baseColorHue: 10 }))
    store.getState().updateSettings({ baseColorHue: 90 })
    expect(undo()).toBe(false)
    expect(store.getState().data.settings.baseColorHue).toBe(90)
  })

  it('does nothing twice, after a no-op, or in another profile', () => {
    const { session, store, ids, semester } = setup()
    const undo = session.undoable(() => store.getState().removeCourse(ids[0]!))
    expect(undo()).toBe(true)
    expect(undo()).toBe(false)
    expect(session.undoable(() => {})()).toBe(false)

    const undoElsewhere = session.undoable(() => store.getState().removeCourse(ids[0]!))
    session.createProfile('Other')
    expect(undoElsewhere()).toBe(false)
    expect(semester()).toBeUndefined()
  })
})
