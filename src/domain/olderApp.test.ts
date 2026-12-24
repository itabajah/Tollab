import { appDataSchema, SUPPORTED_DATA_VERSION, type AppData } from './model'
import { fromOlderApp, refillDetails } from './olderApp'

const EARLY = '2026-12-01T10:00:00.000Z'
const LATE = '2026-12-02T10:00:00.000Z'
const NOW = new Date('2026-12-03T10:00:00.000Z')

const data = (course: object, lastModified: string, semester: object = {}) =>
  appDataSchema.parse({
    semesters: [
      {
        id: 's',
        name: 'Winter',
        courses: [{ id: 'c', name: 'A', color: '', ...course }],
        ...semester,
      },
    ],
    lastModified,
  })
const course = (d: AppData) => d.semesters[0]!.courses[0]!

const homework = [{ id: 'h', title: 'Wet 1', dueDate: '2027-01-01', dueTime: '14:00' }]
const exams = { moedA: '2027-02-01', moedAStart: '09:00' }
const known = data({ homework, exams, gradeType: 'passFail', notes: 'mine' }, EARLY)

describe('fromOlderApp', () => {
  it('ignores a save without a newer edit', () => {
    expect(fromOlderApp(data({ notes: 'stale' }, EARLY), known, 3)).toBe(known)
  })

  it('takes a newer edit, and keeps what the older app dropped', () => {
    const result = fromOlderApp(data({ notes: 'edited' }, LATE), known, 3)
    expect(course(result)).toEqual({ ...course(known), notes: 'edited' })
    expect(result.lastModified).toBe(LATE)
  })

  it('never puts an exam time on another date', () => {
    const moved = data({ exams: { moedA: '2027-02-09' } }, LATE)
    expect(course(fromOlderApp(moved, known, 3)).exams).toMatchObject({
      moedA: '2027-02-09',
      moedAStart: '',
    })
  })

  it('takes what this version saved as it is', () => {
    const own = data({}, EARLY)
    expect(fromOlderApp(own, known, SUPPORTED_DATA_VERSION)).toBe(own)
  })
})

describe('refillDetails', () => {
  it('puts back dropped details, and prefers what was entered since', () => {
    const later = data(
      { homework: [{ ...homework[0], dueTime: '' }], exams: { ...exams, moedAStart: '13:00' } },
      LATE,
    )
    const result = course(refillDetails(later, known, NOW))
    expect(result.exams.moedAStart).toBe('13:00')
    expect(result.homework[0]!.dueTime).toBe('14:00')
    expect(result.gradeType).toBe('passFail')
  })

  it('does not double a class that has its own id', () => {
    const slot = { day: 1, start: '10:00', end: '12:00' }
    const before = data({ schedule: [{ ...slot, id: 'one', room: 'Taub 2' }] }, EARLY)
    const refill = (schedule: object[]) =>
      course(refillDetails(data({ schedule }, LATE), before, NOW)).schedule.map((s) => s.id)
    expect(refill([slot])).toEqual(['one'])
    expect(refill([{ ...slot, id: 'other' }])).toEqual(['other'])
  })
})
