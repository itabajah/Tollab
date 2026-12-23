import { semesterSchema } from './model'
import { semesterMap, semesterWeek } from './semesterMap'

const now = new Date(2026, 11, 23, 11, 0)
const dates = { startDate: '2026-10-28', endDate: '2027-01-28' }
const course = (extra: object) => ({ id: 'c', name: 'C', color: '', ...extra })
const semester = (extra: object) =>
  semesterSchema.parse({ id: 's', name: 'Winter 2026-2027', ...extra })

describe('semesterWeek', () => {
  it('counts weeks from the one classes start in', () => {
    // A Wednesday start: the week before it has no classes yet.
    expect(semesterWeek(dates, new Date(2026, 9, 28))).toEqual({ number: 1, of: 14 })
    expect(semesterWeek(dates, new Date(2026, 10, 1))).toEqual({ number: 2, of: 14 })
    expect(semesterWeek(dates, now)).toEqual({ number: 9, of: 14 })
  })

  it('is null before, after and without dates', () => {
    expect(semesterWeek(dates, new Date(2026, 9, 20))).toBeNull()
    expect(semesterWeek(dates, new Date(2027, 1, 7))).toBeNull()
    expect(semesterWeek({ startDate: '', endDate: '' }, now)).toBeNull()
  })

  it('has no total without an end', () => {
    expect(semesterWeek({ ...dates, endDate: '' }, now)).toEqual({ number: 9, of: null })
  })
})

describe('semesterMap', () => {
  it('places homework and exams in their week and course', () => {
    const map = semesterMap(
      semester({
        ...dates,
        courses: [
          course({
            homework: [
              { id: 'b', title: 'B', dueDate: '2026-12-24' },
              { id: 'a', title: 'A', dueDate: '2026-12-22' },
              { id: 'd', title: 'D', dueDate: '2026-12-21', completed: true },
              { id: 'n', title: 'N' },
            ],
            exams: { moedA: '2027-02-07' },
          }),
        ],
        customExams: [{ id: 'x', name: 'X', date: '2027-02-10' }],
      }),
      now,
    )
    expect(map).toHaveLength(16)
    const thisWeek = map[8]!
    expect(thisWeek).toMatchObject({ number: 9, isNow: true })
    expect(thisWeek.cells[0]!.homework.map((h) => [h.homework.id, h.state])).toEqual([
      ['d', 'done'],
      ['a', 'late'],
      ['b', 'open'],
    ])
    const examWeek = map[15]!
    expect(examWeek.number).toBeNull()
    expect(examWeek.cells.map((cell) => cell.exams.map((e) => e.name))).toEqual([['C'], ['X']])
  })

  it('works from homework alone, and is empty without any date', () => {
    const homework = [{ id: 'a', title: 'A', dueDate: '2026-12-22' }]
    expect(semesterMap(semester({ courses: [course({ homework })] }), now)).toHaveLength(1)
    expect(semesterMap(semester({ courses: [course({})] }), now)).toEqual([])
  })

  it('stays short when a date has a wrong year', () => {
    const homework = [{ id: 'a', title: 'A', dueDate: '2062-12-22' }]
    expect(semesterMap(semester({ ...dates, courses: [course({ homework })] }), now)).toHaveLength(
      40,
    )
  })
})
