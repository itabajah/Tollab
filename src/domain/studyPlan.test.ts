import { semesterSchema, studyPlanSchema, type StudyPlanData } from '@/domain/model'
import {
  finishSession,
  planStudy,
  reopenSession,
  replan,
  semesterStudy,
  type StudyPlanInput,
} from '@/domain/studyPlan'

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

  it.each([0, 5])('copes with a mistyped year of an exam that needs %s hours', (hours) => {
    const exams = [
      { id: 'a', date: '2027-02-05', hours: 1 },
      { id: 'b', date: '9999-02-05', hours },
    ]
    const { sessions, shortfalls } = planStudy(input({ exams }))
    const planned = (id: string) =>
      sessions.filter((s) => s.examId === id).reduce((sum, s) => sum + s.hours, 0)
    expect([planned('a'), planned('b')]).toEqual([1, hours])
    expect(shortfalls).toEqual([])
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

describe('replan', () => {
  const plan = (over: Partial<StudyPlanData> = {}): StudyPlanData =>
    studyPlanSchema.parse({ hours: { a: 8 }, ...over })
  const exams = [{ id: 'a', date: '2027-02-05' }]
  const session = (date: string, done: boolean, hours = 2) => ({
    id: `a@${date}`,
    examId: 'a',
    date,
    hours,
    done,
  })

  it('plans the hours of each exam under stable session ids', () => {
    const { plan: next, shortfalls } = replan(plan(), exams, '2027-02-01')
    expect(next.sessions.map((s) => s.id)).toEqual([
      'a@2027-02-01',
      'a@2027-02-02',
      'a@2027-02-03',
      'a@2027-02-04',
    ])
    expect(next.sessions.every((s) => !s.done)).toBe(true)
    expect(shortfalls).toEqual([])
  })

  it('keeps finished sessions and moves the hours of missed ones forward', () => {
    const before = plan({ sessions: [session('2027-02-01', true), session('2027-02-02', false)] })
    const { plan: next } = replan(before, exams, '2027-02-03')
    expect(next.sessions).toEqual([
      session('2027-02-01', true),
      session('2027-02-03', false, 3),
      session('2027-02-04', false, 3),
    ])
  })

  it('counts what was done today against the time left today', () => {
    const before = plan({ hours: { a: 12 }, sessions: [session('2027-02-04', true, 3)] })
    const { plan: next, shortfalls } = replan(before, exams, '2027-02-04')
    expect(next.sessions).toEqual([
      session('2027-02-04', true, 3),
      { ...session('2027-02-04', false, 1), id: 'a@2027-02-04#2' },
    ])
    expect(shortfalls).toEqual([{ examId: 'a', hours: 8 }])
  })

  it('forgets exams that no longer exist but keeps passed ones', () => {
    const before = plan({
      hours: { a: 8, gone: 5 },
      sessions: [
        session('2027-02-01', true),
        { ...session('2027-02-02', true), id: 'g', examId: 'gone' },
      ],
    })
    const { plan: next, shortfalls } = replan(before, exams, '2027-02-06')
    expect(next.hours).toEqual({ a: 8 })
    expect(next.sessions).toEqual([session('2027-02-01', true)])
    expect(shortfalls).toEqual([])
  })
})

describe('semesterStudy', () => {
  const semester = (over: Record<string, unknown> = {}) =>
    semesterSchema.parse({
      id: 's',
      name: 'Winter 2026-2027',
      startDate: '2026-10-25',
      endDate: '2027-01-28',
      courses: [
        {
          id: 'c',
          name: 'A',
          color: '',
          exams: { moedA: '2027-02-07' },
          midterms: [{ id: 'm', date: '2026-12-28' }],
        },
      ],
      studyPlan: { hours: { 'c:A': 8, 'c:midterm:m': 4 } },
      ...over,
    })
  const days = (study: ReturnType<typeof semesterStudy>, examId: string) =>
    study.plan.sessions.filter((s) => s.examId === examId).map((s) => s.date)

  it('studies for a midterm now, and for the final exams once classes are over', () => {
    const study = semesterStudy(semester(), '2026-12-23')
    expect(days(study, 'c:midterm:m')[0]! >= '2026-12-23').toBe(true)
    expect(days(study, 'c:midterm:m').at(-1)).toBe('2026-12-27')
    expect(days(study, 'c:A')[0]! >= '2027-01-29').toBe(true)
    expect(study.finalsFrom).toBe('2027-01-29')
  })

  it('keeps the days before a midterm light however heavy the exam period is', () => {
    const plan = { hours: { 'c:A': 36, 'c:midterm:m': 5 } }
    const study = semesterStudy(semester({ studyPlan: plan }), '2026-12-23')
    expect(
      study.plan.sessions.filter((s) => s.examId === 'c:midterm:m').map((s) => s.hours),
    ).toEqual([1, 1, 1, 1, 1])
  })

  it('starts on the day the user chose', () => {
    const plan = { hours: { 'c:A': 60 }, finalsFrom: '2027-01-20' }
    const study = semesterStudy(semester({ studyPlan: plan }), '2026-12-23')
    expect(days(study, 'c:A')[0]).toBe('2027-01-20')
    expect(study.shortfalls).toEqual([])
  })

  it('plans nothing for an exam that is left out, but keeps its hours', () => {
    const study = semesterStudy(semester({ hiddenExamIds: ['c:A'] }), '2026-12-23')
    expect(days(study, 'c:A')).toEqual([])
    expect(study.plan.hours['c:A']).toBe(8)
    expect(study.shortfalls).toEqual([])
    expect(study.exams.map((e) => e.id)).toEqual(['c:midterm:m'])
  })

  it('finishes and reopens a session', () => {
    const { plan } = semesterStudy(semester(), '2026-12-23')
    const first = plan.sessions[0]!
    const finished = finishSession(plan, first)
    expect(finished.sessions.filter((s) => s.done)).toEqual([{ ...first, done: true }])
    expect(reopenSession(finished, first.id).sessions.some((s) => s.done)).toBe(false)
  })
})
