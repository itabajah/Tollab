/**
 * The Technion's academic calendar for תשפ״ז (2026-2027), copied from the wall
 * calendar it publishes. The dates in a semester say when there are no classes;
 * this also says why, when there are no exams, and which days follow the timetable
 * of another weekday. A year that isn't here is simply not known.
 */

interface CalendarDay {
  from: string
  /** The last day, when there are several. */
  to?: string
  name: string
  /** Missing when classes are as usual. */
  classes?: string
  /** Missing when exams can take place. */
  exams?: string
}

interface TermCalendar {
  firstClassDay: string
  lastClassDay: string
  examsMoedA: string
  examsMoedB: string
  days: CalendarDay[]
}

const NONE = { classes: 'none', exams: 'none' }

/** By catalog term, as in `semesterTerm`. */
const TERMS: Readonly<Record<string, TermCalendar>> = {
  '2026-200': {
    firstClassDay: '2026-10-28',
    lastClassDay: '2027-01-28',
    examsMoedA: '2027-02-01 to 2027-02-25',
    examsMoedB: '2027-03-03 to 2027-03-21, and 2027-03-26',
    days: [
      { from: '2026-11-09', name: 'Sigd' },
      { from: '2026-12-05', to: '2026-12-12', name: 'Hanukkah' },
      { from: '2026-12-09', to: '2026-12-11', name: 'Hanukkah break', ...NONE },
      { from: '2026-12-20', name: 'Fast of the Tenth of Tevet', exams: 'none' },
      { from: '2026-12-24', name: 'Christmas Eve', exams: 'none from 16:30' },
      { from: '2026-12-25', name: 'Christmas', ...NONE },
      { from: '2026-12-31', name: 'New Year’s Eve', exams: 'none from 16:30' },
      { from: '2027-01-01', name: 'New Year’s Day', exams: 'none' },
      { from: '2027-01-23', name: 'Tu BiShvat' },
      { from: '2027-01-29', to: '2027-01-31', name: 'Break before the exams', ...NONE },
      { from: '2027-02-07', name: 'Start of Ramadan (expected)' },
      { from: '2027-02-26', to: '2027-03-02', name: 'Break between semesters', ...NONE },
      {
        from: '2027-03-08',
        name: 'Eve of Eid al-Fitr, end of Ramadan (expected)',
        exams: 'none after 16:30',
      },
      { from: '2027-03-09', name: 'Eid al-Fitr', ...NONE },
      { from: '2027-03-22', name: 'Fast of Esther', classes: 'end at 16:30', exams: 'none' },
      { from: '2027-03-23', name: 'Purim', ...NONE },
    ],
  },
  '2026-201': {
    firstClassDay: '2027-03-24',
    lastClassDay: '2027-07-08',
    examsMoedA: '2027-07-12 to 2027-08-04',
    examsMoedB: '2027-08-10 to 2027-08-27',
    days: [
      { from: '2027-03-24', name: 'Shushan Purim, opening ceremony of the semester' },
      { from: '2027-04-21', to: '2027-04-29', name: 'Passover', ...NONE },
      { from: '2027-04-25', to: '2027-04-28', name: 'Feast of the Prophet Shuaib', ...NONE },
      { from: '2027-05-02', name: 'Easter', exams: 'none' },
      { from: '2027-05-03', name: 'Eve of Holocaust Remembrance Day' },
      {
        from: '2027-05-04',
        name: 'Holocaust Remembrance Day',
        classes: 'stop from 09:45 to 11:30',
        exams: 'none',
      },
      {
        from: '2027-05-10',
        name: 'Eve of Memorial Day',
        classes: 'end at 18:30, ceremony from 11:00 to 12:00',
        exams: 'none after 16:30',
      },
      { from: '2027-05-11', name: 'Memorial Day', ...NONE },
      { from: '2027-05-12', name: 'Independence Day', ...NONE },
      { from: '2027-05-16', name: 'Eve of Eid al-Adha', exams: 'none' },
      { from: '2027-05-17', name: 'Eid al-Adha', exams: 'none' },
      {
        from: '2027-05-19',
        name: 'Day before Student Day',
        classes: 'end at 18:30',
        exams: 'none from 14:30',
      },
      { from: '2027-05-20', name: 'Student Day', ...NONE },
      { from: '2027-05-21', name: 'Day after Student Day', ...NONE },
      { from: '2027-05-25', name: 'Lag BaOmer' },
      { from: '2027-05-31', name: 'Monday', classes: 'follow the Wednesday timetable' },
      { from: '2027-06-02', name: 'Entrepreneurship and career day', ...NONE },
      { from: '2027-06-04', name: 'Jerusalem Day' },
      { from: '2027-06-06', name: 'Sunday', classes: 'follow the Thursday timetable' },
      { from: '2027-06-10', to: '2027-06-12', name: 'Shavuot', ...NONE },
      { from: '2027-07-09', to: '2027-07-11', name: 'Break before the exams', ...NONE },
      { from: '2027-07-22', name: 'Fast of the Seventeenth of Tammuz', exams: 'none' },
      { from: '2027-08-05', to: '2027-08-09', name: 'Break between the exam periods', ...NONE },
      { from: '2027-08-11', name: 'Eve of Tisha B’Av', exams: 'none after 16:30' },
      { from: '2027-08-12', name: 'Tisha B’Av', ...NONE },
    ],
  },
  '2026-202': {
    firstClassDay: '2027-08-29',
    lastClassDay: '2027-10-25',
    examsMoedA: '2027-10-29 and 2027-11-05',
    examsMoedB: '2027-11-19 and 2027-11-26',
    days: [
      { from: '2027-10-01', to: '2027-10-03', name: 'Rosh Hashanah', ...NONE },
      { from: '2027-10-04', name: 'Fast of Gedaliah', exams: 'none' },
      { from: '2027-10-10', to: '2027-10-11', name: 'Yom Kippur', ...NONE },
      { from: '2027-10-12', name: 'Day after Yom Kippur', exams: 'none' },
      { from: '2027-10-15', to: '2027-10-23', name: 'Sukkot and Simchat Torah', ...NONE },
      { from: '2027-10-24', name: 'Day after Sukkot', exams: 'none' },
      { from: '2027-10-25', name: 'Memorial day for October 7 and the war' },
    ],
  },
}

/** What the calendar says from today on. Null for a term it doesn't have. */
export function technionCalendar(term: string | null, today: string) {
  const calendar = term ? TERMS[term] : undefined
  if (!calendar) return null
  const { firstClassDay, lastClassDay, examsMoedA, examsMoedB, days } = calendar
  return {
    first_class_day: firstClassDay,
    last_class_day: lastClassDay,
    exams_moed_a: examsMoedA,
    exams_moed_b: examsMoedB,
    days: days.filter(({ from, to = from }) => to >= today),
  }
}
