import fixture from './__fixtures__/moodle.ics?raw'
import cheesefork from './__fixtures__/cheesefork.ics?raw'
import { formatClock, formatYmd } from '@/lib/dates'
import { readMoodleCalendar } from './moodle'

const calendar = (...events: Array<[summary: string, start: string, end?: string]>) =>
  [
    'BEGIN:VCALENDAR',
    'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024100700//EN',
    ...events.flatMap(([summary, start, end = start], i) => [
      'BEGIN:VEVENT',
      `UID:${i}@moodle`,
      `SUMMARY:${summary}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n')

const only = (...event: [string, string, string?]) => readMoodleCalendar(calendar(event)).events[0]!

describe('readMoodleCalendar', () => {
  it('reads the title, course, notes and due time of an assignment', () => {
    const { events, openings } = readMoodleCalendar(fixture)
    const due = new Date('2027-01-07T21:59:00Z')
    expect(events[0]).toMatchObject({
      id: '501@moodle26.technion.ac.il',
      title: 'גיליון 9',
      category: '02340247',
      dueDate: formatYmd(due),
      dueTime: formatClock(due),
      isDeadline: true,
    })
    expect(events[0]!.notes).toBe(`להגיש בזוגות, קובץ אחד. ${'פירוט '.repeat(20)}`.trim())
    expect(openings).toBe(1)
    expect(events).toHaveLength(7)
  })

  it.each([
    ['Sheet 1 is due', 'Sheet 1'],
    ['Quiz 1 closes', 'Quiz 1'],
    ['בוחן 1 נסגר', 'בוחן 1'],
    ['יש להגיש את גיליון 1', 'גיליון 1'],
    ['מועד הגשה: גיליון 1', 'גיליון 1'],
    ["יש להגיש את 'גיליון 1'", 'גיליון 1'],
    ["יש להגיש את 'תרגיל א''", "תרגיל א'"],
    ['תאריך הגשה 5', 'תאריך הגשה 5'],
    ['תאריך הגשה 5 - רטוב', '5 - רטוב'],
    ['נסגר ב Quiz 6', 'Quiz 6'],
  ])('%s is homework called %s', (summary, title) => {
    expect(only(summary, '20270107T100000')).toMatchObject({ title, isDeadline: true })
  })

  it('takes the end of a quiz that is open for a few days', () => {
    expect(only('Quiz closes', '20270107T100000', '20270109T120000')).toMatchObject({
      dueDate: '2027-01-09',
      dueTime: '12:00',
      isDeadline: true,
    })
  })

  it('leaves out Hebrew events that say a quiz opens', () => {
    const read = readMoodleCalendar(calendar(['נפתח ב Quiz 6', '20270107T100000']))
    expect(read).toEqual({ events: [], openings: 1 })
  })

  it('doubts events that do not say they are due', () => {
    expect(only('הקלטת הרצאה', '20270107T100000').isDeadline).toBe(false)
    expect(only('Office hours', '20270107T100000', '20270107T110000').isDeadline).toBe(false)
    expect(only('Sheet 1 is due to be graded', '20270107T100000').isDeadline).toBe(false)
  })

  it('skips events without a usable date', () => {
    expect(readMoodleCalendar(calendar(['Sheet 1 is due', 'soon'])).events).toEqual([])
  })

  it('refuses files that are not from Moodle', () => {
    expect(() => readMoodleCalendar('<html>')).toThrow('not a calendar file')
    expect(() => readMoodleCalendar(cheesefork)).toThrow('not from Moodle')
  })
})
