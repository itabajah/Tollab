import { planStudy, type StudyPlanInput } from '@/domain/studyPlan'

// 2027-02-01 is a Monday.
const input = (over: Partial<StudyPlanInput> = {}): StudyPlanInput => ({
  from: '2027-02-01',
  exams: [],
  hoursByWeekday: [4, 4, 4, 4, 4, 4, 4],
  daysOff: [],
  ...over,
})

const hoursFor = (plan: ReturnType<typeof planStudy>, examId: string) =>
  plan.sessions.filter((s) => s.examId === examId).reduce((sum, s) => sum + s.hours, 0)

describe('planStudy', () => {
  it('returns nothing without exams', () => {
    expect(planStudy(input())).toEqual({ sessions: [], shortfalls: [] })
  })

  it('spreads the hours evenly over the days before the exam', () => {
    const plan = planStudy(input({ exams: [{ id: 'a', date: '2027-02-05', hours: 8 }] }))
    expect(plan.sessions).toEqual([
      { examId: 'a', date: '2027-02-01', hours: 2 },
      { examId: 'a', date: '2027-02-02', hours: 2 },
      { examId: 'a', date: '2027-02-03', hours: 2 },
      { examId: 'a', date: '2027-02-04', hours: 2 },
    ])
  })

  it('never schedules on or after the exam, on a day off, or on a zero-hour weekday', () => {
    const plan = planStudy(
      input({
        exams: [{ id: 'a', date: '2027-02-08', hours: 12 }],
        daysOff: ['2027-02-03'],
        hoursByWeekday: [4, 4, 4, 4, 4, 0, 0],
      }),
    )
    expect(plan.sessions.map((s) => s.date)).toEqual([
      '2027-02-01',
      '2027-02-02',
      '2027-02-04',
      '2027-02-07',
    ])
    expect(hoursFor(plan, 'a')).toBe(12)
  })

  it('leaves every exam day free of study', () => {
    const plan = planStudy(
      input({
        exams: [
          { id: 'a', date: '2027-02-03', hours: 4 },
          { id: 'b', date: '2027-02-05', hours: 4 },
        ],
      }),
    )
    expect(plan.sessions.some((s) => s.date === '2027-02-03')).toBe(false)
    expect(plan.shortfalls).toEqual([])
  })

  it('puts the nearest exam on the day right before it', () => {
    const plan = planStudy(
      input({
        exams: [
          { id: 'late', date: '2027-02-10', hours: 20 },
          { id: 'soon', date: '2027-02-04', hours: 6 },
        ],
      }),
    )
    const before = plan.sessions.filter((s) => s.date === '2027-02-03')
    expect(before[0]?.examId).toBe('soon')
    expect(hoursFor(plan, 'soon')).toBe(6)
    expect(hoursFor(plan, 'late')).toBe(20)
  })

  it('starts a later exam early when the days after the first one are not enough', () => {
    const plan = planStudy(
      input({
        exams: [
          { id: 'a', date: '2027-02-05', hours: 4 },
          { id: 'b', date: '2027-02-07', hours: 10 },
        ],
      }),
    )
    expect(plan.shortfalls).toEqual([])
    expect(plan.sessions.some((s) => s.examId === 'b' && s.date < '2027-02-05')).toBe(true)
  })

  it('reports the hours that do not fit instead of overloading a day', () => {
    const plan = planStudy(input({ exams: [{ id: 'a', date: '2027-02-03', hours: 20 }] }))
    expect(hoursFor(plan, 'a')).toBe(8)
    expect(plan.shortfalls).toEqual([{ examId: 'a', hours: 12 }])
    expect(Math.max(...plan.sessions.map((s) => s.hours))).toBe(4)
  })

  it('reports all hours of an exam that is today or has an invalid date', () => {
    const plan = planStudy(
      input({
        exams: [
          { id: 'today', date: '2027-02-01', hours: 3 },
          { id: 'bad', date: '', hours: 2 },
        ],
      }),
    )
    expect(plan.sessions).toEqual([])
    expect(plan.shortfalls).toEqual([
      { examId: 'today', hours: 3 },
      { examId: 'bad', hours: 2 },
    ])
  })

  it('works in half hours, rounding needs up and daily limits down', () => {
    const plan = planStudy(
      input({
        exams: [{ id: 'a', date: '2027-02-02', hours: 1.2 }],
        hoursByWeekday: [0, 1.9, 0, 0, 0, 0, 0],
      }),
    )
    expect(plan.sessions).toEqual([{ examId: 'a', date: '2027-02-01', hours: 1.5 }])
  })
})
