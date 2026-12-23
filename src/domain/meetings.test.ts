import { semesterSchema } from './model'
import {
  courseMeeting,
  currentMeeting,
  laterToday,
  meetingsOn,
  minutesBetween,
  nextDayWithClasses,
} from './meetings'

const at = (day: number, time: string) => new Date(`2026-12-${day}T${time}`)
const slot = (id: string, day: number, start: string, end: string) => ({ id, day, start, end })
// 23 December 2026 is a Wednesday (3).
const semester = (extra: object = {}) =>
  semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    startDate: '2026-10-25',
    endDate: '2027-01-28',
    courses: [
      {
        id: 'a',
        name: 'A',
        color: '',
        schedule: [slot('late', 3, '14:30', '16:30'), slot('early', 3, '10:30', '12:30')],
      },
      {
        id: 'b',
        name: 'B',
        color: '',
        schedule: [slot('night', 3, '23:00', '01:00'), slot('empty', 3, '09:00', '09:00')],
      },
    ],
    ...extra,
  })
const ids = (meetings: Array<{ slot: { id: string } }>) => meetings.map((m) => m.slot.id)

describe('meetings', () => {
  it('lists a day in order, without empty classes', () => {
    expect(ids(meetingsOn(semester(), at(23, '08:00')))).toEqual(['early', 'late', 'night'])
    expect(meetingsOn(semester(), at(24, '08:00'))).toEqual([])
  })

  it('has none on a day off, or after classes end', () => {
    expect(meetingsOn(semester({ daysOff: ['2026-12-23'] }), at(23, '08:00'))).toEqual([])
    expect(meetingsOn(semester(), new Date(2027, 1, 3))).toEqual([])
  })

  it('finds the class in session, from its first minute until its end', () => {
    expect(currentMeeting(semester(), at(23, '10:30'))?.slot.id).toBe('early')
    expect(currentMeeting(semester(), at(23, '12:29'))?.slot.id).toBe('early')
    expect(currentMeeting(semester(), at(23, '12:30'))).toBeNull()
    expect(currentMeeting(semester(), at(24, '00:30'))?.slot.id).toBe('night')
  })

  it('finds what is left of today and the next day with classes', () => {
    expect(ids(laterToday(semester(), at(23, '11:00')))).toEqual(['late', 'night'])
    const next = nextDayWithClasses(semester(), at(23, '11:00'))
    expect(next?.date.getDate()).toBe(30)
    expect(nextDayWithClasses(semester({ courses: [] }), at(23, '11:00'))).toBeNull()
  })

  it('finds the class of one course', () => {
    expect(courseMeeting(semester(), 'a', at(23, '11:00'))).toMatchObject({ live: true })
    const next = courseMeeting(semester(), 'a', at(23, '13:00'))
    expect(next).toMatchObject({ live: false, meeting: { slot: { id: 'late' } } })
    expect(courseMeeting(semester(), 'gone', at(23, '13:00'))).toBeNull()
  })

  it('rounds minutes up, so a running class never has 0 left', () => {
    expect(minutesBetween(at(23, '12:29:30'), at(23, '12:30'))).toBe(1)
  })
})
