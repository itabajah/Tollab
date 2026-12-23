import { buildCalendarIcs, type CalendarExport } from '@/services/exporters/calendarIcs'

const NOW = new Date('2026-12-23T10:00:00Z')

const build = (over: Partial<CalendarExport> = {}) =>
  buildCalendarIcs({ name: 'Tollab', weekly: [], dated: [], ...over }, NOW)

const unfold = (ics: string) => ics.replace(/\r\n /g, '')

const lecture = {
  uid: 'c1-s1',
  title: 'הרצאה: אלגוריתמים 1',
  location: 'טאוב 2',
  description: '',
  day: 0,
  start: '10:30',
  end: '12:30',
  from: '2026-10-28',
  until: '2027-01-24',
  daysOff: ['2026-12-06', '2026-12-07'],
}

describe('buildCalendarIcs', () => {
  it('writes a calendar envelope with CRLF line ends', () => {
    const ics = build()
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('repeats a class weekly from its first real day to the last class day', () => {
    const ics = unfold(build({ weekly: [lecture] }))
    // 2026-10-28 is a Wednesday, so the first Sunday class is on 2026-11-01.
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20261101T103000')
    expect(ics).toContain('DTEND;TZID=Asia/Jerusalem:20261101T123000')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270124T205959Z')
    expect(ics).toContain('LOCATION:טאוב 2')
    expect(ics).toContain('UID:c1-s1@tollab')
  })

  it('skips days off that fall on the weekday of the class', () => {
    const ics = unfold(build({ weekly: [lecture] }))
    expect(ics.match(/EXDATE.*/g)).toEqual(['EXDATE;TZID=Asia/Jerusalem:20261206T103000'])
  })

  it('leaves out a class with no occurrence or no valid range', () => {
    expect(build({ weekly: [{ ...lecture, until: '2026-10-30' }] })).not.toContain('BEGIN:VEVENT')
    expect(build({ weekly: [{ ...lecture, from: '' }] })).not.toContain('BEGIN:VEVENT')
  })

  it('ends a class that crosses midnight on the next day', () => {
    const ics = build({ weekly: [{ ...lecture, start: '23:00', end: '01:00' }] })
    expect(ics).toContain('DTEND;TZID=Asia/Jerusalem:20261102T010000')
  })

  it('writes a dated item without times as an all-day event', () => {
    const ics = build({
      dated: [
        { uid: 'c1:A', title: 'Moed A', description: '', date: '2026-12-31', start: '', end: '' },
      ],
    })
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231')
    expect(ics).toContain('DTEND;VALUE=DATE:20270101')
  })

  it('writes a dated item with times as a timed event', () => {
    const ics = build({
      dated: [
        {
          uid: 'm',
          title: 'Midterm',
          description: '',
          date: '2027-01-21',
          start: '17:30',
          end: '19:30',
        },
      ],
    })
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20270121T173000')
    expect(ics).toContain('DTEND;TZID=Asia/Jerusalem:20270121T193000')
  })

  it('escapes text so a title cannot break the file', () => {
    const ics = build({
      dated: [
        {
          uid: 'x',
          title: 'a,b;c\\d\nEND:VEVENT',
          description: '',
          date: '2027-01-21',
          start: '',
          end: '',
        },
      ],
    })
    expect(ics).toContain('SUMMARY:a\\,b\\;c\\\\d\\nEND:VEVENT')
    expect(ics.match(/\r\nEND:VEVENT/g)).toHaveLength(1)
  })

  it('keeps an id with line breaks on one line', () => {
    const uid = 'x\r\nEND:VEVENT\nBEGIN:VEVENT'
    const ics = build({
      dated: [{ uid, title: 'Exam', description: '', date: '2027-01-21', start: '', end: '' }],
    })
    expect(ics).toContain('UID:xEND:VEVENTBEGIN:VEVENT@tollab')
    expect(ics.match(/\r\nBEGIN:VEVENT/g)).toHaveLength(1)
  })

  it('folds long Hebrew lines at 75 bytes without splitting a letter', () => {
    const title = 'מבוא למערכות הפעלה '.repeat(8).trim()
    const ics = build({
      dated: [{ uid: 'x', title, description: '', date: '2027-01-21', start: '', end: '' }],
    })
    const bytes = (s: string) => new TextEncoder().encode(s).length
    expect(Math.max(...ics.split('\r\n').map(bytes))).toBeLessThanOrEqual(75)
    expect(unfold(ics)).toContain(`SUMMARY:${title}`)
  })

  it('describes the Israeli clock change', () => {
    const ics = build()
    expect(ics).toContain('TZID:Asia/Jerusalem')
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU')
  })
})
