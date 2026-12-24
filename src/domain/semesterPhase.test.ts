import { courseSchema, semesterSchema, type Semester } from './model'
import { currentSemesterOption, semesterPhase } from './semesterPhase'

const day = (ymd: string) => new Date(`${ymd}T12:00:00`)
const semester = (over: Record<string, unknown>): Semester =>
  semesterSchema.parse({ id: 's', name: 'Exchange', ...over })
const course = (moedA: string, moedB = '') =>
  courseSchema.parse({ id: moedA, name: 'C', color: '', exams: { moedA, moedB } })

describe('semesterPhase', () => {
  it.each([
    ['Winter 2026-2027', '2026-09-01', 'before'],
    ['Winter 2026-2027', '2026-12-23', 'classes'],
    ['חורף 2026-2027', '2027-01-20', 'classes'],
    ['Winter 2026-2027', '2027-04-10', 'over'],
    ['Spring 2026', '2026-02-01', 'before'],
    ['Spring 2026', '2026-05-01', 'classes'],
    ['Spring 2026', '2026-12-23', 'over'],
    ['Summer 2026', '2026-10-20', 'classes'],
    ['Summer 2026', '2026-11-01', 'over'],
    ['Exchange', '2026-12-23', 'classes'],
  ])('judging by the name, %s on %s is %s', (name, ymd, phase) => {
    expect(semesterPhase(semester({ name }), day(ymd))).toBe(phase)
  })

  it('takes the exam period from the exams when the class dates are unknown', () => {
    const s = semester({
      name: 'Winter 2026-2027',
      courses: [course('2027-02-01', '2027-03-01')],
    })
    expect(semesterPhase(s, day('2027-01-31'))).toBe('classes')
    expect(semesterPhase(s, day('2027-02-01'))).toBe('exams')
    expect(semesterPhase(s, day('2027-03-01'))).toBe('exams')
    expect(semesterPhase(s, day('2027-03-02'))).toBe('over')
  })

  it.each([
    ['Winter 2026-2027', '2026-12-10'], // of a course that lasts half a semester
    ['Spring 2026', '2026-05-20'],
    ['Exchange', '2027-02-01'],
  ])('goes on with the classes of %s after an exam on %s', (name, exam) => {
    const s = semester({ name, courses: [course(exam)] })
    const next = new Date(`${exam}T12:00:00`)
    next.setDate(next.getDate() + 1)
    expect(semesterPhase(s, next)).toBe('classes')
  })

  it.each([
    ['2026-10-24', 'before'],
    ['2026-10-25', 'classes'],
    ['2027-01-24', 'classes'],
    ['2027-01-25', 'exams'], // studying, a week before the first exam
    ['2027-03-01', 'exams'],
    ['2027-03-02', 'over'],
  ])('follows the saved class dates: %s is %s', (ymd, phase) => {
    const s = semester({
      name: 'Winter 2026-2027',
      startDate: '2026-10-25',
      endDate: '2027-01-24',
      courses: [course('2027-02-01', '2027-03-01')],
    })
    expect(semesterPhase(s, day(ymd))).toBe(phase)
  })

  it('expects exams after the classes when none are entered, or only midterms', () => {
    for (const courses of [[], [course('2026-12-01')]]) {
      const s = semester({ endDate: '2027-01-24', courses })
      expect(semesterPhase(s, day('2026-12-01'))).toBe('classes')
      expect(semesterPhase(s, day('2027-02-10'))).toBe('exams')
      expect(semesterPhase(s, day('2027-06-01'))).toBe('over')
    }
  })
})

describe('currentSemesterOption', () => {
  it.each([
    ['2026-01-15', 'Winter 2025-2026'],
    ['2026-03-15', 'Spring 2026'],
    ['2026-06-15', 'Spring 2026'],
    ['2026-08-15', 'Summer 2026'],
    ['2026-10-25', 'Winter 2026-2027'],
    ['2026-12-23', 'Winter 2026-2027'],
  ])('on %s suggests %s', (day, name) => {
    expect(currentSemesterOption(new Date(`${day}T12:00:00`))).toBe(name)
  })
})
