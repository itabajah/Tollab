import { describe, expect, it } from 'vitest'
import { DAY_NAMES } from './dateDoubt'
import { technionCalendar } from './technionCalendar'
import { formatYmd, parseYmd } from '@/lib/dates'

/** What Tollab gets from the published dates for the same semesters (checked 2026-12-26). */
const PUBLISHED = {
  '2026-200': ['2026-10-28', '2027-01-28', '2026-12-09 2026-12-10 2026-12-11'],
  '2026-201': [
    '2027-03-24',
    '2027-07-08',
    '2027-04-21 2027-04-22 2027-04-23 2027-04-25 2027-04-26 2027-04-27 2027-04-28 2027-04-29 2027-05-11 2027-05-12 2027-05-20 2027-05-21 2027-06-02 2027-06-10 2027-06-11',
  ],
  '2026-202': [
    '2027-08-29',
    '2027-10-25',
    '2027-10-01 2027-10-03 2027-10-10 2027-10-11 2027-10-15 2027-10-17 2027-10-18 2027-10-19 2027-10-20 2027-10-21 2027-10-22',
  ],
} as const

describe('technionCalendar', () => {
  it.each(Object.entries(PUBLISHED))('agrees with the published dates of %s', (term, dates) => {
    const [first, last, off] = dates
    const calendar = technionCalendar(term, '2026-10-01')!
    expect([calendar.first_class_day, calendar.last_class_day]).toEqual([first, last])
    const without = new Set<string>()
    for (const { from, to = from, classes } of calendar.days) {
      if (classes !== 'none') continue
      for (const day = parseYmd(from)!; formatYmd(day) <= to; day.setDate(day.getDate() + 1))
        if (day.getDay() !== 6 && formatYmd(day) >= first && formatYmd(day) <= last)
          without.add(formatYmd(day))
    }
    // The wall calendar also has no classes on Christmas, a Friday.
    without.delete('2026-12-25')
    expect([...without].sort().join(' ')).toBe(off)
  })

  it('names the weekday of a day that follows another timetable', () => {
    const swapped = technionCalendar('2026-201', '2027-01-01')!.days.filter(({ classes }) =>
      classes?.startsWith('follow'),
    )
    expect(swapped.map(({ from }) => from)).toEqual(['2027-05-31', '2027-06-06'])
    for (const { from, name } of swapped) expect(DAY_NAMES[parseYmd(from)!.getDay()]).toBe(name)
  })

  it('leaves out what is over, and knows nothing of other years', () => {
    expect(technionCalendar('2026-200', '2026-12-11')!.days[0]!.name).toBe('Hanukkah')
    expect(technionCalendar('2026-200', '2026-12-26')!.days[0]!.name).toBe('New Year’s Eve')
    expect(technionCalendar('2025-200', '2026-01-01')).toBeNull()
    expect(technionCalendar(null, '2026-01-01')).toBeNull()
  })
})
