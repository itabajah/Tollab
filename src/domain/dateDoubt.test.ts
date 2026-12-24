import { assistantChangeSchema } from './assistant'
import { dateDoubt, type DateDoubt } from './dateDoubt'
import { semesterSchema } from './model'

const NOW = new Date(2026, 11, 23, 18, 0)
const semester = semesterSchema.parse({
  id: 's',
  name: 'Winter',
  startDate: '2026-10-25',
  endDate: '2027-01-28',
  courses: [
    { id: 'algo', name: 'Algorithms', color: '', exams: { moedA: '2027-02-14' } },
    { id: 'calc', name: 'Calculus', color: '', exams: { moedB: '2027-03-07' } },
  ],
})
const homework = (due_date: string, day?: string) => ({
  type: 'add_homework',
  course: 'algo',
  title: 'HW 1',
  due_date,
  written_day: day,
})
const exam = (kind: string, date: string, course = 'algo') => ({
  type: 'exam_date',
  course,
  exam: kind,
  date,
})
const doubt = (change: object, of = semester) =>
  dateDoubt(of, assistantChangeSchema.parse(change), NOW)

describe('dateDoubt', () => {
  it.each<[string, object, DateDoubt | null]>([
    ['homework in the semester', homework('2026-12-27', 'Sunday'), null],
    ['homework without a date', homework(''), null],
    ['homework on a Saturday', homework('2026-12-26'), null],
    ['another day of the week', homework('2026-12-27', 'Monday'), 'weekday'],
    ['a date that passed', homework('2026-11-08'), 'past'],
    ['homework long after classes', homework('2027-03-14'), 'outside'],
    ['an exam of another year', exam('A', '2028-02-14'), 'outside'],
    ['an exam on a Saturday', exam('A', '2027-02-13'), 'saturday'],
    ['a final during classes', exam('A', '2027-01-10'), 'inClasses'],
    ['a midterm during classes', exam('midterm', '2027-01-10'), null],
    ['moed B before moed A', exam('B', '2027-02-11'), 'order'],
    ['moed B by its id', exam('algo:B', '2027-02-11'), 'order'],
    ['moed A after moed B', exam('A', '2027-03-10', 'calc'), 'order'],
    ['moed B after moed A', exam('B', '2027-03-14'), null],
    ['something without a date', { type: 'day_off', date: '2020-01-01' }, null],
  ])('%s', (_, change, expected) => {
    expect(doubt(change)).toBe(expected)
  })

  it('goes by how far away it is when the semester has no dates', () => {
    const open = { ...semester, startDate: '', endDate: '' }
    expect(doubt(exam('B', '2027-03-14'), open)).toBeNull()
    expect(doubt(homework('2027-12-27'), open)).toBe('outside')
  })
})
