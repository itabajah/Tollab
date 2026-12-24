import icsFixture from './__fixtures__/cheesefork.ics?raw'
import winterFixture from './__fixtures__/cheesefork-winter-2026.ics?raw'
import { parseIcs, translateSemesterName, unfoldIcsLines, type CalendarCourse } from './ics'

const ics = (lines: string[]): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n')

const vevent = (...props: string[]): string[] => ['BEGIN:VEVENT', ...props, 'END:VEVENT']

function courseByName(courses: CalendarCourse[], name: string): CalendarCourse {
  const found = courses.find((c) => c.name === name)
  if (!found) throw new Error(`course not found: ${name}`)
  return found
}

describe('unfoldIcsLines', () => {
  it('joins CRLF space-folded lines, dropping exactly one leading space', () => {
    expect(unfoldIcsLines('SUMMARY:Hello\r\n  World')).toEqual(['SUMMARY:Hello World'])
  })

  it('joins tab-folded continuation lines', () => {
    expect(unfoldIcsLines('SUMMARY:AB\r\n\tCD')).toEqual(['SUMMARY:ABCD'])
  })

  it('handles LF and bare CR line endings', () => {
    expect(unfoldIcsLines('A:1\n B\rC:2')).toEqual(['A:1B', 'C:2'])
  })

  it('joins multiple consecutive continuation lines', () => {
    expect(unfoldIcsLines('A:12\r\n 34\r\n 56')).toEqual(['A:123456'])
  })

  it('keeps a continuation line with no preceding line as its own line', () => {
    expect(unfoldIcsLines(' X\r\nB:2')).toEqual([' X', 'B:2'])
  })

  it('leaves unfolded lines untouched', () => {
    expect(unfoldIcsLines('A:1\r\nB:2\r\nC:3')).toEqual(['A:1', 'B:2', 'C:3'])
  })
})

describe('translateSemesterName', () => {
  it('translates אביב with the year kept', () => {
    expect(translateSemesterName('אביב 2026')).toBe('Spring 2026')
  })

  it('translates חורף with a year range kept', () => {
    expect(translateSemesterName('חורף 2025-2026')).toBe('Winter 2025-2026')
  })

  it('translates קיץ', () => {
    expect(translateSemesterName('קיץ 2025')).toBe('Summer 2025')
  })

  it('passes English names through unchanged', () => {
    expect(translateSemesterName('Spring 2026')).toBe('Spring 2026')
    expect(translateSemesterName('Imported Semester')).toBe('Imported Semester')
  })
})

const slot = (day: number, start: string, end: string) => ({ day, start, end })

/** Written by Cheesefork's own calendar code, from the real Winter 2026-2027 catalog. */
describe('parseIcs — a real Cheesefork calendar', () => {
  const calendar = parseIcs(winterFixture)

  it('reads the semester and when its classes run', () => {
    expect(calendar).toMatchObject({
      semesterName: 'Winter 2026-2027',
      startDate: '2026-10-28',
      // The rule says UNTIL=20270129T000000Z, the midnight after the last day.
      endDate: '2027-01-28',
      daysOff: ['2026-12-09', '2026-12-10'],
    })
  })

  it('reads type, number, lecturer and room of each class', () => {
    expect(courseByName(calendar.courses, 'מערכות הפעלה').classes).toEqual([
      {
        ...slot(0, '09:30', '11:30'),
        type: 'lecture',
        number: '10',
        title: '',
        room: 'טאוב- מדמ"ח 7',
        lecturer: 'ד"ר אנסטסיה ברגינסקי',
      },
      {
        ...slot(1, '12:30', '14:30'),
        type: 'tutorial',
        number: '11',
        title: '',
        room: 'אולמן 302',
        lecturer: 'מר עמית אלנתן אוחיון',
      },
    ])
  })

  it('keeps the kind of sport as the title of a sports class', () => {
    expect(courseByName(calendar.courses, 'חינוך גופני - כושר בנים').classes).toMatchObject([
      { type: 'other', title: 'פונקציונלי', number: '11' },
    ])
  })

  it('does not take an event the user drew for a course', () => {
    expect(calendar.courses.filter((c) => !c.isCourse).map((c) => c.name)).toEqual(['עבודה'])
  })

  it('gives each course its own exams', () => {
    expect(courseByName(calendar.courses, 'אלגוריתמים 1').exams).toMatchObject({
      moedA: '2027-02-07',
      moedB: '2027-03-07',
    })
  })
})

describe('parseIcs — older fixture', () => {
  const { courses, semesterName } = parseIcs(icsFixture)

  it('finds the courses in event order, with the numbers taken out of their names', () => {
    expect(courses.map((c) => [c.number, c.name])).toEqual([
      ['', 'אלגוריתמים 1'],
      ['', 'מבוא למערכות הפעלה'],
      ['236363', 'תכנות מערכות'],
      // Only its exam is in the file.
      ['', 'מבוא למערכות'],
    ])
    expect(semesterName).toBe('Spring 2026')
  })

  it('lists a class that is repeated every week once', () => {
    expect(courseByName(courses, 'אלגוריתמים 1').classes).toMatchObject([
      slot(0, '10:30', '12:30'),
      slot(3, '14:30', '15:30'),
    ])
  })

  it('unfolds and unescapes text', () => {
    expect(courseByName(courses, 'אלגוריתמים 1').classes[0]?.lecturer).toBe(
      "מרצה: פרופ' יובל רבני. הרצאה שבועית על מבני נתונים מתקדמים, חמדנות ותכנות דינמי.",
    )
  })

  it('never gives a course the exam of one whose name is part of its own', () => {
    expect(courseByName(courses, 'מבוא למערכות הפעלה').exams.moedA).toBe('')
    expect(courseByName(courses, 'מבוא למערכות').exams.moedA).not.toBe('')
  })
})

describe('parseIcs — events', () => {
  const one = (...props: string[]) => parseIcs(ics(vevent(...props))).courses

  it('returns nothing for empty input', () => {
    expect(parseIcs('')).toEqual({
      courses: [],
      semesterName: null,
      startDate: '',
      endDate: '',
      daysOff: [],
    })
  })

  it.each([
    ['no summary', ['DTSTART:20260315T103000', 'DTEND:20260315T123000']],
    ['no start', ['SUMMARY:הרצאה - קורס', 'DTEND:20260315T123000']],
    ['no end', ['SUMMARY:הרצאה - קורס', 'DTSTART:20260315T103000']],
    ['an unreadable start', ['SUMMARY:הרצאה - קורס', 'DTSTART:TBD', 'DTEND:20260315T123000']],
  ])('skips a class with %s', (_, props) => {
    expect(one(...props)).toEqual([])
  })

  it('takes the course number from where the type would be', () => {
    expect(
      one('SUMMARY:234247 - אלגוריתמים 1', 'DTSTART:20260315T103000', 'DTEND:20260315T123000'),
    ).toMatchObject([{ number: '234247', name: 'אלגוריתמים 1', isCourse: true }])
  })

  it('unescapes backslash sequences', () => {
    const [course] = one(
      'SUMMARY:הרצאה - קורס',
      'DTSTART:20260315T103000',
      'DTEND:20260315T123000',
      'DESCRIPTION:A\\;B\\NC\\\\D',
    )
    expect(course?.classes[0]?.lecturer).toBe('A;B\nC\\D')
  })

  it('ignores the text of a reminder inside the event', () => {
    const [course] = one(
      'SUMMARY:הרצאה - קורס',
      'DTSTART:20260315T103000',
      'DTEND:20260315T123000',
      'DESCRIPTION:דניאל כהן',
      'BEGIN:VALARM',
      'DESCRIPTION:Event reminder',
      'SUMMARY:Alarm',
      'END:VALARM',
    )
    expect(course).toMatchObject({ name: 'קורס', classes: [{ lecturer: 'דניאל כהן' }] })
  })

  it('ends classes on the day of an UNTIL that is not midnight', () => {
    const text = ics(
      vevent(
        'SUMMARY:הרצאה - קורס',
        'DTSTART:20260315T103000',
        'DTEND:20260315T123000',
        'RRULE:FREQ=WEEKLY;UNTIL=20260628T235959',
      ),
    )
    expect(parseIcs(text).endDate).toBe('2026-06-28')
  })
})

describe('parseIcs — exams', () => {
  const exam = (summary: string, ...props: string[]) =>
    parseIcs(ics(vevent(`SUMMARY:${summary}`, ...props))).courses

  it.each(['מועד א אלגברה', "מועד א' - אלגברה", 'מועד א׳ - אלגברה', 'מבחן מועד א - אלגברה'])(
    'reads "%s"',
    (summary) => {
      expect(exam(summary, 'DTSTART;VALUE=DATE:20260710')).toMatchObject([
        { name: 'אלגברה', classes: [], exams: { moedA: '2026-07-10', moedAStart: '' } },
      ])
    },
  )

  it('keeps the hours', () => {
    expect(
      exam('מועד ב - אלגברה', 'DTSTART:20260710T090000', 'DTEND:20260710T120000')[0]?.exams,
    ).toMatchObject({ moedB: '2026-07-10', moedBStart: '09:00', moedBEnd: '12:00' })
  })

  it('does not take a midterm for the exam', () => {
    expect(
      exam('בוחן מועד א - אלגברה', 'DTSTART:20260510T090000', 'DTEND:20260510T110000')[0]?.exams
        .moedA ?? '',
    ).toBe('')
  })
})

describe('parseIcs — semester name', () => {
  it.each([
    ['NAME:אביב 2026', 'Spring 2026'],
    ['X-WR-CALNAME:קיץ 2025', 'Summer 2025'],
    ['X-WR-CALNAME:סמסטר אביב', null],
    ['X-WR-CALNAME:Spring 2026 schedule', null],
  ])('reads %s as %s', (line, name) => {
    expect(parseIcs(ics([line])).semesterName).toBe(name)
  })

  it('falls back to a season and year in an event', () => {
    const text = ics(vevent('SUMMARY:לוח מבחנים חורף 2025-2026', 'DTSTART:20260101'))
    expect(parseIcs(text).semesterName).toBe('Winter 2025-2026')
  })
})
