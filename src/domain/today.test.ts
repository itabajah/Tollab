import { semesterSchema } from './model'
import { t } from '@/lib/i18n'
import { renderQuips, type QuipKind } from './quips'
import { headline, headlineQuip, openHomework, todoSummary } from './today'

const homework = (...dates: string[]) =>
  dates.map((dueDate, i) => ({ id: `h${i}`, title: `H${i}`, dueDate }))
const semester = (course: object = {}, extra: object = {}) =>
  semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    startDate: '2026-10-25',
    endDate: '2027-01-28',
    courses: [
      {
        id: 'c',
        name: 'C',
        color: '',
        schedule: [{ day: 3, start: '10:30', end: '12:30' }],
        exams: { moedA: '2027-02-07' },
        ...course,
      },
    ],
    ...extra,
  })

describe('headline', () => {
  it.each([
    ['2026-10-01T10:00', 'before'],
    ['2026-12-23T09:00', 'nextClass'],
    ['2026-12-23T11:00', 'class'],
    ['2026-12-23T13:00', 'noMoreClasses'],
    ['2026-12-24T13:00', 'noClassesToday'],
    ['2027-02-01T13:00', 'exam'],
    ['2027-04-20T13:00', 'over'],
  ])('at %s is %s', (now, kind) => {
    expect(headline(semester(), new Date(now)).kind).toBe(kind)
  })

  it('puts an exam today before the classes of that day', () => {
    const midterm = { customExams: [{ id: 'x', name: 'Midterm', date: '2026-12-23' }] }
    expect(headline(semester({}, midterm), new Date('2026-12-23T11:00'))).toMatchObject({
      kind: 'exam',
      days: 0,
    })
  })

  it('knows an exam period without exams, and a course without times', () => {
    expect(headline(semester({ exams: {} }), new Date('2027-02-01T10:00')).kind).toBe('noMoreExams')
    expect(headline(semester({ schedule: [] }), new Date('2026-12-23T10:00')).kind).toBe(
      'noClassTimes',
    )
  })
})

describe('headlineQuip', () => {
  const quip = (now: string, course: object = {}) => {
    const s = semester(course)
    const date = new Date(now)
    return headlineQuip(headline(s, date), date, openHomework(s))
  }
  const from = (kind: QuipKind, vars = {}) => renderQuips(kind, vars)

  it.each<[string, QuipKind, object]>([
    ['2026-12-23T11:00', 'class_now', {}],
    ['2026-12-23T10:20', 'class_soon', {}],
    ['2026-12-23T13:00', 'done_today', {}],
    ['2026-12-24T13:00', 'no_classes_today', {}],
    ['2026-12-25T13:00', 'weekend', {}],
    ['2026-12-24T03:00', 'late_night', {}],
    ['2026-12-23T13:00', 'no_schedule', { schedule: [] }],
    ['2026-12-23T13:00', 'hw_overdue', { homework: homework('2026-12-22') }],
    ['2026-12-23T13:00', 'hw_today', { homework: homework('2026-12-23') }],
    ['2026-12-23T13:00', 'hw_tomorrow', { homework: homework('2026-12-24') }],
    ['2027-02-07T13:00', 'exam_today', {}],
    ['2027-02-06T13:00', 'exam_tomorrow', {}],
    ['2027-02-04T13:00', 'exam_soon', {}],
    ['2027-02-01T13:00', 'exam', {}],
    ['2027-04-20T13:00', 'all_clear', {}],
  ])('at %s says something for %s', (now, kind, course) => {
    expect(from(kind)).toContain(quip(now, course))
  })

  it('names the start of the next class', () => {
    expect(from('class_next', { start: '10:30' })).toContain(quip('2026-12-23T09:00'))
  })

  it('stays the same for a quarter of an hour', () => {
    expect(quip('2026-12-23T11:00')).toBe(quip('2026-12-23T11:14'))
    const hours = ['11:00', '11:15', '11:30', '11:45', '12:00', '12:15']
    const lines = new Set(hours.map((time) => quip(`2026-12-23T${time}`)))
    expect(lines.size).toBeGreaterThan(1)
  })

  it('has a line for every kind that needs no context', () => {
    for (const kind of Object.keys(t.quips) as QuipKind[]) {
      expect(renderQuips(kind, {}).join()).not.toMatch(/[{}]/)
      expect(renderQuips(kind, {})).not.toHaveLength(0)
    }
  })
})

describe('todoSummary', () => {
  const now = new Date('2026-12-23T13:00')
  const summary = (...dates: string[]) =>
    todoSummary(openHomework(semester({ homework: homework(...dates) })), now)

  it('says what presses, else how many are open', () => {
    expect(summary('2026-12-22', '2026-12-23', '2026-12-24', '2026-12-30')).toBe(
      '1 late, 2 due by tomorrow',
    )
    expect(summary('2026-12-30', '')).toBe('2 open')
    expect(summary()).toBe('')
  })
})
