import { appDataSchema, semesterSchema, type Semester } from '@/domain/model'
import { mergeAppData } from '@/domain/merge3'
import { applyMoodle, type MoodleChoices } from './applyMoodle'
import type { MoodleEvent } from './moodle'

const NOW = { date: '2027-01-01', time: '12:00' }

const event = (id: string, more: Partial<MoodleEvent> = {}): MoodleEvent => ({
  id,
  title: `Sheet ${id}`,
  category: '02340247',
  dueDate: '2027-01-07',
  dueTime: '23:59',
  notes: '',
  isDeadline: true,
  ...more,
})

const semester = (homework: object[] = [], more: object = {}) =>
  semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    courses: [
      { id: 'algo', name: 'אלגוריתמים 1', number: '234247', color: '', homework },
      { id: 'calc', name: 'Calculus', color: '' },
    ],
    ...more,
  })

const run = (to: Semester, events: MoodleEvent[], choices: MoodleChoices = {}) =>
  applyMoodle(to, events, choices, NOW)
const homework = (s: Semester, course = 0) => s.courses[course]!.homework
const items = (result: ReturnType<typeof run>) => result.groups.flatMap((g) => g.items)

describe('applyMoodle', () => {
  it('adds homework with its due time and notes to the right course', () => {
    const { semester: after, added } = run(semester(), [event('1', { notes: 'In pairs' })])
    expect(added).toBe(1)
    expect(homework(after)).toMatchObject([
      { title: 'Sheet 1', dueDate: '2027-01-07', dueTime: '23:59', notes: 'In pairs' },
    ])
  })

  it.each([
    ['234247', 'algo'],
    ['02340247.200', 'algo'],
    ['02340247.201', ''],
    ['234247 - Algorithms', 'algo'],
    ['אלגוריתמים 1', 'algo'],
    ['calculus', 'calc'],
    ['Calculus 2', ''],
    ['', ''],
  ])('finds the course of %s', (category, courseId) => {
    expect(run(semester(), [event('1', { category })]).groups[0]?.courseId).toBe(courseId)
  })

  it('changes nothing when the same file comes again', () => {
    const first = run(semester(), [event('1'), event('2', { dueDate: '2027-01-09' })]).semester
    const again = run(first, [event('1'), event('2', { dueDate: '2027-01-09' })])
    expect(again.semester).toEqual(first)
    expect(items(again).map((i) => i.status)).toEqual(['same', 'same'])
  })

  it('keeps what the user did with the homework when Moodle moves it', () => {
    const first = run(semester(), [event('1')]).semester
    Object.assign(homework(first)[0]!, { completed: true, title: 'Mine', notes: 'Page 4' })
    const { semester: after, moved } = run(first, [event('1', { dueDate: '2027-01-10' })])
    expect(moved).toBe(1)
    expect(homework(after)).toMatchObject([
      { completed: true, title: 'Mine', notes: 'Page 4', dueDate: '2027-01-10' },
    ])
  })

  it('leaves a date the user changed, and asks only when Moodle moves its own', () => {
    const first = run(semester(), [event('1')]).semester
    homework(first)[0]!.dueDate = '2027-01-05'
    expect(items(run(first, [event('1')]))[0]?.status).toBe('same')

    const moved = [event('1', { dueDate: '2027-01-10' })]
    const asked = run(first, moved)
    expect(items(asked)[0]).toMatchObject({ status: 'moved', edited: true, checked: false })
    expect(homework(asked.semester)[0]?.dueDate).toBe('2027-01-05')
    // Declined once, so it isn't asked again.
    expect(items(run(asked.semester, moved))[0]?.status).toBe('same')
    const taken = run(first, moved, { include: { '1': true } }).semester
    expect(homework(taken)[0]?.dueDate).toBe('2027-01-10')
  })

  it('does not bring back homework the user deleted or left out', () => {
    const events = [event('1'), event('2', { dueDate: '2027-01-09' })]
    const first = run(semester(), events, { include: { '2': false } }).semester
    first.courses[0]!.homework = []
    const again = run(first, events)
    expect(again.added).toBe(0)
    expect(items(again).map((i) => i.status)).toEqual(['leftOut', 'leftOut'])
    expect(homework(run(first, events, { include: { '1': true } }).semester)).toHaveLength(1)
  })

  it('recognizes homework the user typed in before, and follows it from then on', () => {
    const typed = [{ id: 'mine', title: 'HW one', dueDate: '2027-01-07' }]
    const first = run(semester(typed), [event('1')])
    expect(items(first)[0]).toMatchObject({ status: 'typed', homework: { id: 'mine' } })
    expect(homework(first.semester)).toHaveLength(1)

    const { semester: after } = run(first.semester, [event('1', { dueDate: '2027-01-10' })])
    expect(homework(after)).toMatchObject([{ id: 'mine', dueDate: '2027-01-10' }])
  })

  it('does not guess which of two deadlines on one day was typed in', () => {
    const typed = [{ id: 'mine', title: 'HW one', dueDate: '2027-01-07' }]
    expect(run(semester(typed), [event('1'), event('2')]).added).toBe(2)
    const named = [{ id: 'mine', title: 'sheet 2', dueDate: '2027-01-07' }]
    const result = run(semester(named), [event('1'), event('2')])
    expect(items(result).map((i) => i.status)).toEqual(['new', 'typed'])
  })

  it('leaves past deadlines and doubtful events for the user to tick', () => {
    const result = run(semester(), [
      event('1', { dueDate: '2027-01-01', dueTime: '11:59' }),
      event('2', { isDeadline: false }),
    ])
    expect(items(result).map((i) => i.checked)).toEqual([false, false])
    expect(items(result)[0]?.past).toBe(true)
  })

  it('asks about an unknown course every time, and remembers the answer', () => {
    const events = [event('1', { category: 'Lab' })]
    const first = run(semester(), events)
    expect(first.added).toBe(0)
    expect(first.semester).toEqual(semester())
    const chosen = run(semester(), events, { courses: { Lab: 'calc' } }).semester
    expect(homework(chosen, 1)).toHaveLength(1)
    expect(run(chosen, events).groups[0]?.courseId).toBe('calc')
  })

  it('makes one homework when two synced devices import the same file', () => {
    const app = (s: Semester) =>
      appDataSchema.parse({ semesters: [s], lastModified: '2027-01-01T10:00:00.000Z' })
    const base = app(semester())
    const [a, b] = [app(run(semester(), [event('1')]).semester), app(semester())]
    b.semesters = [run(b.semesters[0]!, [event('1'), event('2')]).semester]
    const merged = mergeAppData(base, a, b, new Date('2027-01-01T11:00:00Z'))
    expect(homework(merged.semesters[0]!).map((hw) => hw.id)).toEqual(['moodle-1', 'moodle-2'])
  })
})
