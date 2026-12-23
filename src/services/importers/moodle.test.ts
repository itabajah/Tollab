import fixture from './__fixtures__/moodle.ics?raw'
import cheesefork from './__fixtures__/cheesefork.ics?raw'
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
    expect(events[0]).toMatchObject({
      id: '501@moodle26.technion.ac.il',
      title: 'גיליון 9',
      category: '02340247.200',
      // 21:59 UTC, whatever the clock of the computer running this.
      dueDate: '2027-01-07',
      dueTime: '23:59',
      isDeadline: true,
    })
    expect(events[0]!.notes).toBe(`להגיש בזוגות, קובץ אחד. ${'פירוט '.repeat(20)}`.trim())
    expect(openings).toBe(1)
    expect(events).toHaveLength(7)
  })

  it.each([
    ['Sheet 1 is due', 'Sheet 1'],
    ['Quiz 1 closes', 'Quiz 1'],
    ['יש להגיש את גיליון 1', 'גיליון 1'],
    ['מועד הגשה: גיליון 1', 'גיליון 1'],
    ["יש להגיש את 'גיליון 1'", 'גיליון 1'],
    ["יש להגיש את 'תרגיל א''", "תרגיל א'"],
    ['תאריך הגשה 5', 'תאריך הגשה 5'],
    ['תאריך הגשה 5 - רטוב', '5 - רטוב'],
    ['תאריך הגשה Quiz 7', 'Quiz 7'],
    ['Partner groups (sheet 2) (Due date)', 'Partner groups (sheet 2)'],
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
    expect(read).toEqual({ events: [], openings: 1, meetings: 0 })
  })

  it('doubts events that do not say they are due', () => {
    expect(only('הקלטת הרצאה', '20270107T100000').isDeadline).toBe(false)
    expect(only('סקר על מועד השלמה נסגרת', '20270107T100000').isDeadline).toBe(false)
    expect(only('Office hours', '20270107T100000', '20270107T110000').isDeadline).toBe(false)
    expect(only('Sheet 1 is due to be graded', '20270107T100000').isDeadline).toBe(false)
  })

  it('leaves out a series of meetings, but not a repeated deadline', () => {
    const days = ['20270103', '20270104', '20270105']
    const { events, meetings } = readMoodleCalendar(
      calendar(
        ...days.map((d) => ['Zoom', `${d}T165500Z`, `${d}T182500Z`] as [string, string, string]),
        ...days.map((d) => ['Quiz is due', `${d}T215900Z`] as [string, string]),
      ),
    )
    expect(meetings).toBe(3)
    expect(events.map((e) => e.title)).toEqual(['Quiz', 'Quiz', 'Quiz'])
  })

  it('follows summer time, and the day changes at midnight in Israel', () => {
    expect(only('Sheet is due', '20270701T215900Z')).toMatchObject({
      dueDate: '2027-07-02',
      dueTime: '00:59',
    })
  })

  it('skips events without a usable date', () => {
    expect(readMoodleCalendar(calendar(['Sheet 1 is due', 'soon'])).events).toEqual([])
    expect(readMoodleCalendar(calendar(['Sheet 1 is due', '20271341T100000Z'])).events).toEqual([])
  })

  it('refuses files that are not from Moodle', () => {
    expect(() => readMoodleCalendar('<html>')).toThrow('not a calendar file')
    expect(() => readMoodleCalendar(cheesefork)).toThrow('not from Moodle')
  })
})
