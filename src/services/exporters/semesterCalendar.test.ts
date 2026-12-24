import { semesterSchema } from '@/domain/model'
import { semesterCalendar } from './semesterCalendar'

const ALL = { classes: true, exams: true, midterms: true, homework: true }
const semester = (more: object = {}) =>
  semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    startDate: '2026-10-28',
    endDate: '2027-01-24',
    daysOff: ['2026-12-06'],
    courses: [
      {
        id: 'c',
        name: 'אלגוריתמים 1',
        color: '',
        location: 'טאוב',
        schedule: [
          {
            id: 'l',
            day: 0,
            start: '10:30',
            end: '12:30',
            type: 'lecture',
            number: '10',
            lecturer: 'כהן',
          },
          { id: 't', day: 1, start: '10:30', end: '12:30', type: 'tutorial', room: 'טאוב 2' },
        ],
        exams: { moedA: '2027-02-05', moedB: '2027-03-05', moedAStart: '09:00', moedAEnd: '12:00' },
        midterms: [
          { id: 'A', moed: 'A', date: '2026-12-22', start: '18:30', end: '20:30', note: 'x' },
        ],
        homework: [
          { id: 'h1', title: 'HW 1', dueDate: '2026-12-01', dueTime: '23:59' },
          { id: 'h2', title: 'HW 2', dueDate: '2026-12-08' },
          { id: 'h3', title: 'Done', dueDate: '2026-12-08', completed: true },
          { id: 'h4', title: 'Undated' },
        ],
      },
    ],
    ...more,
  })

describe('semesterCalendar', () => {
  it('leaves out a class that ends when it starts', () => {
    const s = semester()
    s.courses[0]!.schedule[0]!.end = s.courses[0]!.schedule[0]!.start
    expect(semesterCalendar(s, ALL).weekly.map(({ uid }) => uid)).toEqual(['c-t'])
  })

  it('exports each class with its own room, else the room of the course', () => {
    const { weekly } = semesterCalendar(semester(), ALL)
    expect(weekly).toMatchObject([
      {
        uid: 'c-l',
        title: 'אלגוריתמים 1 (Lecture 10)',
        location: 'טאוב',
        description: 'כהן',
        from: '2026-10-28',
        until: '2027-01-24',
        daysOff: ['2026-12-06'],
      },
      { uid: 'c-t', title: 'אלגוריתמים 1 (Tutorial)', location: 'טאוב 2' },
    ])
  })

  it('exports exams, midterms and open homework with their times', () => {
    const { dated } = semesterCalendar(semester(), ALL)
    expect(dated.map((d) => [d.title, d.date, d.start, d.end])).toEqual([
      ['אלגוריתמים 1 (Moed A)', '2027-02-05', '09:00', '12:00'],
      ['אלגוריתמים 1 (Moed B)', '2027-03-05', '', ''],
      ['אלגוריתמים 1 (Midterm)', '2026-12-22', '18:30', '20:30'],
      ['HW 1 (אלגוריתמים 1)', '2026-12-01', '23:29', '23:59'],
      ['HW 2 (אלגוריתמים 1)', '2026-12-08', '', ''],
    ])
  })

  it('leaves out exams the user hid and kinds that were not chosen', () => {
    const { dated, weekly } = semesterCalendar(semester({ hiddenExamIds: ['c:B'] }), {
      ...ALL,
      classes: false,
      homework: false,
    })
    expect(weekly).toEqual([])
    expect(dated.map((d) => d.uid)).toEqual(['c:A', 'c-midterm-A'])
  })

  it('says when classes cannot be exported because the semester has no dates', () => {
    const result = semesterCalendar(semester({ endDate: '' }), ALL)
    expect(result.missingDates).toBe(true)
    expect(result.weekly).toEqual([])
    expect(semesterCalendar(semester(), ALL).missingDates).toBe(false)
  })

  it('treats homework due at the very start of a day as an all-day event', () => {
    const { dated } = semesterCalendar(
      semester({
        courses: [
          {
            id: 'c',
            name: 'A',
            color: '',
            homework: [{ id: 'h', title: 'x', dueDate: '2026-12-01', dueTime: '00:10' }],
          },
        ],
      }),
      ALL,
    )
    expect(dated[0]).toMatchObject({ start: '', end: '' })
  })
})
