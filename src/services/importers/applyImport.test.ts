import { appDataSchema, scheduleSlotSchema, type AppData } from '@/domain/model'
import catalogRaw from './__fixtures__/catalog-2026-200.json?raw'
import {
  applyImport,
  applyImports,
  findTargetSemester,
  type CourseReport,
  type ImportChoices,
} from './applyImport'
import { parseCatalog } from './catalog'
import type { ImportedClass } from './ics'
import type { ImportedCourse, ImportedSemester } from './readImport'

const catalog = parseCatalog(JSON.parse(catalogRaw))
const entry = (number: string) => catalog.get(number)!

const NO_EXAMS = {
  moedA: '',
  moedB: '',
  moedAStart: '',
  moedAEnd: '',
  moedBStart: '',
  moedBEnd: '',
}

const lecture = (day: number, start: string, more: Partial<ImportedClass> = {}): ImportedClass => ({
  day,
  start,
  end: `${String(Number(start.slice(0, 2)) + 2).padStart(2, '0')}${start.slice(2)}`,
  type: 'lecture',
  number: '10',
  title: '',
  room: 'טאוב 2',
  lecturer: 'ד"ר כהן',
  ...more,
})

const course = (more: Partial<ImportedCourse> = {}): ImportedCourse => {
  const name = more.name ?? 'אלגוריתמים 1'
  return {
    key: `${more.number ?? ''}|${name}`,
    name,
    number: '',
    classes: [],
    exams: NO_EXAMS,
    isCourse: true,
    matches: [],
    ...more,
  }
}

const winter = (
  courses: ImportedCourse[],
  more: Partial<ImportedSemester> = {},
): ImportedSemester => ({
  name: 'Winter 2026-2027',
  term: '2026-200',
  dates: null,
  datesAreOfficial: false,
  courses,
  ...more,
})

const makeData = (semesters: unknown[] = [], settings = {}): AppData =>
  appDataSchema.parse({ semesters, settings, lastModified: '2026-01-01T00:00:00.000Z' })

/** Data with one Winter 2026-2027 semester that holds these saved courses. */
const saved = (...courses: Array<Record<string, unknown>>) =>
  makeData([
    {
      id: 'sem1',
      name: 'Winter 2026-2027',
      courses: courses.map((c, i) => ({
        id: `c${i + 1}`,
        name: 'אלגוריתמים 1',
        color: 'hsl(0, 45%, 50%)',
        ...c,
      })),
    },
  ])

/** Applies one course and returns it as saved, with its part of the report. */
function importOne(data: AppData, imported: ImportedCourse, choices: ImportChoices = {}) {
  const result = applyImport(data, winter([imported]), choices)
  const report: CourseReport = result.report.courses[0]!
  const all = result.data.semesters.flatMap((s) => s.courses)
  return { ...result, report, course: all.find((c) => c.name === report.name)! }
}

describe('applyImport — which semester', () => {
  it('creates the semester the file names', () => {
    const { data, report } = applyImport(makeData(), winter([course()]))
    expect(report.created).toBe(true)
    expect(data.semesters).toMatchObject([
      { name: 'Winter 2026-2027', term: '2026-200', courses: [{ name: 'אלגוריתמים 1' }] },
    ])
  })

  it.each(['WINTER 2026-2027', 'חורף 2026-2027'])('uses the saved semester %s', (name) => {
    const data = makeData([{ id: 'sem1', name, courses: [] }])
    const result = applyImport(data, winter([course()]))
    expect(result.data.semesters).toMatchObject([{ id: 'sem1', name, courses: [{}] }])
    expect(result.report.created).toBe(false)
  })

  it('never puts it into another semester on its own', () => {
    const data = makeData([{ id: 'sem1', name: 'Spring 2026', courses: [] }])
    expect(findTargetSemester(data, winter([]))).toBeUndefined()
    const result = applyImport(data, winter([course()]))
    expect(result.data.semesters[0]).toBe(data.semesters[0])
    expect(result.data.semesters).toHaveLength(2)
  })

  it('follows the user to another semester, but leaves its dates alone', () => {
    const data = makeData([{ id: 'sem1', name: 'Spring 2026', courses: [] }])
    const dates = { startDate: '2026-10-25', endDate: '2027-01-28', daysOff: [] }
    const { data: next } = applyImport(data, winter([course()], { dates }), {}, 'sem1')
    expect(next.semesters).toMatchObject([
      { id: 'sem1', startDate: '', endDate: '', courses: [{ name: 'אלגוריתמים 1' }] },
    ])
  })

  it('replaces known dates only with official ones', () => {
    const data = makeData([
      { id: 'sem1', name: 'Winter 2026-2027', startDate: '2026-10-20', endDate: '2027-01-20' },
    ])
    const dates = { startDate: '2026-10-25', endDate: '2027-01-28', daysOff: ['2026-12-09'] }
    const guessed = applyImport(data, winter([], { dates }))
    expect(guessed.data.semesters[0]?.startDate).toBe('2026-10-20')
    const official = applyImport(data, winter([], { dates, datesAreOfficial: true }))
    expect(official.data.semesters[0]).toMatchObject(dates)
    expect(official.report.datesChanged).toBe(true)
  })
})

describe('applyImport — the dates of the semester', () => {
  const data = makeData([
    {
      id: 'sem1',
      name: 'Winter 2026-2027',
      startDate: '2026-10-20',
      endDate: '2027-01-20',
      daysOff: ['2026-11-11', '2026-12-09'],
    },
  ])
  const official = (dates: ImportedSemester['dates']) =>
    winter([], {
      dates,
      datesAreOfficial: true,
      fileDates: { startDate: '2026-10-28', endDate: '' },
    })

  it('keeps the days off the user added', () => {
    const dates = { startDate: '2026-10-25', endDate: '2027-01-28', daysOff: ['2026-12-09'] }
    const { data: next, report } = applyImport(data, official(dates))
    const expected = { ...dates, daysOff: ['2026-11-11', '2026-12-09'] }
    expect(next.semesters[0]).toMatchObject(expected)
    expect(report.dates).toEqual(expected)
  })

  it('never empties a date, when only the other one is published', () => {
    const dates = { startDate: '', endDate: '2027-01-28', daysOff: [] }
    const start = (from: AppData) => applyImport(from, official(dates)).data.semesters[0]
    expect(start(data)).toMatchObject({ startDate: '2026-10-20', endDate: '2027-01-28' })
    // A new semester has only the file to go by.
    expect(start(makeData())).toMatchObject({ startDate: '2026-10-28', endDate: '2027-01-28' })
  })
})

describe('applyImport — new courses', () => {
  it('fills a course from the file and the catalog', () => {
    const { course: made, report } = importOne(
      makeData(),
      course({ classes: [lecture(1, '10:30')], matches: [entry('02340247')] }),
    )
    expect(made).toMatchObject({
      number: '02340247',
      points: entry('02340247').points,
      faculty: entry('02340247').faculty,
      lecturer: 'ד"ר כהן',
      location: 'טאוב 2',
      exams: { moedA: '2027-02-07', moedB: '2027-03-07' },
      schedule: [{ id: 'lecture-10', type: 'lecture', room: 'טאוב 2', source: 'import' }],
    })
    expect(report.status).toBe('new')
    expect(report.addedExams).toHaveLength(2)
  })

  it('keeps the calendar’s exam dates when the catalog has none', () => {
    const exams = { ...NO_EXAMS, moedA: '2027-02-01', moedAStart: '09:00', moedAEnd: '12:00' }
    expect(importOne(makeData(), course({ exams })).course.exams).toEqual(exams)
  })

  it('fits any number of lecturers into the field', () => {
    const classes = Array.from({ length: 30 }, (_, i) =>
      lecture(i % 6, '08:30', { number: String(i), lecturer: `פרופ׳ ישראל ישראלי ${i}` }),
    )
    const made = importOne(makeData(), course({ classes })).course
    expect(made.lecturer).toMatch(/ישראלי \d+$/)
    expect(made.lecturer.length).toBeLessThanOrEqual(200)
    expect(made.location).toBe('טאוב 2')
  })

  it('gives each new course the next colour of the theme', () => {
    const colors = (settings: object) =>
      applyImport(
        makeData([], settings),
        winter([course(), course({ name: 'ב' })]),
      ).data.semesters[0]!.courses.map((c) => c.color)
    expect(new Set(colors({})).size).toBe(2)
    expect(colors({ colorTheme: 'mono' })).toEqual(['hsl(0, 0%, 50%)', 'hsl(0, 0%, 50%)'])
  })

  it('leaves out what is not a course, unless the user adds it', () => {
    const work = course({ name: 'עבודה', isCourse: false })
    const result = applyImport(makeData(), winter([work]))
    expect(result.report.courses[0]?.status).toBe('skipped')
    expect(result.data.semesters[0]?.courses).toEqual([])
    const added = applyImport(makeData(), winter([work]), { include: { [work.key]: true } })
    expect(added.data.semesters[0]?.courses).toHaveLength(1)
  })
})

describe('applyImport — which saved course', () => {
  const names = (data: AppData, imported: ImportedCourse) =>
    applyImport(data, winter([imported])).data.semesters[0]!.courses.map((c) => c.name)

  it('matches the old and new form of a number, whatever the name', () => {
    const data = saved({ name: 'Algorithms', number: '234247' })
    expect(names(data, course({ matches: [entry('02340247')] }))).toEqual(['Algorithms'])
  })

  it('keeps courses apart when one name contains the other', () => {
    expect(names(saved({ name: 'מעבדה לפיסיקה 1' }), course({ name: 'פיסיקה 1' }))).toEqual([
      'מעבדה לפיסיקה 1',
      'פיסיקה 1',
    ])
  })

  it('keeps courses apart when they share a name but not a number', () => {
    const data = saved({ name: 'מערכות הפעלה', number: '02340123' })
    const other = course({ name: 'מערכות הפעלה', number: '01040823' })
    expect(names(data, other)).toHaveLength(2)
  })
})

describe('applyImport — a name that several courses share', () => {
  const both = [entry('01040823'), entry('02340123')]
  const shared = course({ name: 'מערכות הפעלה', matches: both })

  it('fills in nothing until it is known which one it is', () => {
    const { course: made, report } = importOne(makeData(), shared)
    expect(made).toMatchObject({ number: '', points: '', exams: NO_EXAMS })
    expect(report.candidates.map((c) => c.number)).toEqual(['01040823', '02340123'])
  })

  it('uses the one the user picks, and still offers the choice', () => {
    const { course: made, report } = importOne(makeData(), shared, {
      numbers: { [shared.key]: '02340123' },
    })
    expect(made.number).toBe('02340123')
    expect(report.candidates).toHaveLength(2)
  })

  it('asks again when a course is saved with a number, since that was a guess', () => {
    const data = saved({ name: 'מערכות הפעלה', number: '1040823' })
    const { report, data: next } = importOne(data, shared)
    expect(report.candidates).toHaveLength(2)
    expect(next.semesters[0]!.courses).toEqual(data.semesters[0]!.courses)
  })
})

describe('applyImport — a number the old Tollab guessed', () => {
  const [wrong, right] = [entry('01040823'), entry('02340123')]
  const homework = [{ id: 'h', title: 'גיליון 1' }]
  const guessed = {
    name: 'מערכות הפעלה',
    number: wrong.number,
    points: wrong.points,
    faculty: wrong.faculty,
    lecturer: 'המרצה שלי',
    homework,
  }
  const found = course({ name: guessed.name, matches: [right], lookalikes: [wrong, right] })

  it('finds the course by its name, and corrects what came with the number', () => {
    const { data, course: next } = importOne(saved(guessed), found)
    expect(data.semesters[0]!.courses).toHaveLength(1)
    expect(next).toMatchObject({
      id: 'c1',
      number: right.number,
      points: right.points,
      faculty: right.faculty,
      lecturer: 'המרצה שלי',
      homework,
    })
  })

  it('keeps a number that nothing explains, because the user typed it', () => {
    const { course: next } = importOne(saved({ ...guessed, number: '555555' }), found)
    expect(next).toMatchObject({ id: 'c1', number: '555555', points: wrong.points })
  })

  it('does not mix up two courses when one has the number of the other', () => {
    const data = saved({ name: 'מערכות', number: right.number }, { ...guessed, homework: [] })
    const imported = winter([course({ name: 'מערכות' }), found])
    const { courses } = applyImport(data, imported).data.semesters[0]!
    expect(courses.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(courses[1]!.number).toBe(right.number)
  })

  it('asks before it uses a course with a longer name', () => {
    const longer = { ...entry('02340247'), name: 'אלגוריתמים 1 מתקדם' }
    const data = saved({ number: longer.number, exams: { moedA: '2027-02-01' } })
    const imported = course({ key: 'c1', matches: [longer], lookalikes: [longer] })
    const { report, data: next } = importOne(data, imported)
    expect(next.semesters[0]!.courses).toEqual(data.semesters[0]!.courses)
    expect(report.candidates.map((c) => c.number)).toEqual([longer.number])
    const picked = importOne(data, imported, { numbers: { c1: longer.number } })
    expect(picked.course.exams.moedA).toBe(longer.exams.moedA)
  })
})

describe('applyImport — importing again', () => {
  const first = importOne(
    makeData(),
    course({ classes: [lecture(0, '10:30'), lecture(2, '10:30', { type: 'tutorial' })] }),
  ).data

  it('returns the same data when nothing changed', () => {
    const again = importOne(
      first,
      course({ classes: [lecture(0, '10:30'), lecture(2, '10:30', { type: 'tutorial' })] }),
    )
    expect(again.data).toBe(first)
    expect(again.report.status).toBe('unchanged')
  })

  it('moves a class that moved, keeping its id', () => {
    const { course: next, report } = importOne(
      first,
      course({
        classes: [
          lecture(1, '08:30', { room: 'אולמן 1' }),
          lecture(2, '10:30', { type: 'tutorial' }),
        ],
      }),
    )
    expect(next.schedule).toMatchObject([
      { id: 'lecture-10', day: 1, start: '08:30', room: 'אולמן 1' },
      { id: 'tutorial-10', day: 2 },
    ])
    expect(report.changedClasses).toHaveLength(1)
    expect(report.questions).toEqual([])
  })

  it('removes an imported class that is gone', () => {
    const { course: next, report } = importOne(first, course({ classes: [lecture(0, '10:30')] }))
    expect(next.schedule).toHaveLength(1)
    expect(report.removedClasses).toMatchObject([{ type: 'tutorial' }])
  })

  it('leaves classes alone when the file has none for the course', () => {
    expect(importOne(first, course()).data).toBe(first)
  })
})

describe('applyImport — what the user entered', () => {
  const typed = { day: 4, start: '16:00', end: '17:00' }

  it('adds the details to a class saved by the old version', () => {
    const data = saved({ schedule: [{ day: 0, start: '10:30', end: '12:30' }] })
    const { course: next } = importOne(data, course({ classes: [lecture(0, '10:30')] }))
    expect(next.schedule).toMatchObject([{ id: '0-10:30-12:30', type: 'lecture', room: 'טאוב 2' }])
  })

  it('keeps a typed class, unless the user agrees to remove it', () => {
    const data = saved({ schedule: [typed] })
    const imported = course({ classes: [lecture(0, '10:30')] })
    const kept = importOne(data, imported)
    expect(kept.course.schedule).toHaveLength(2)
    expect(kept.report.questions).toMatchObject([{ kind: 'removeClass', answer: false }])
    const id = kept.report.questions[0]!.id
    const removed = importOne(data, imported, { answers: { [id]: true } })
    expect(removed.course.schedule).toMatchObject([{ day: 0 }])
    expect(removed.report.removedClasses).toMatchObject([typed])
  })

  it('never overwrites details', () => {
    const details = { points: '9', lecturer: 'אני', faculty: 'שלי', syllabus: 'x', location: 'כאן' }
    const { course: next } = importOne(
      saved(details),
      course({ classes: [lecture(0, '10:30')], matches: [entry('02340247')] }),
    )
    expect(next).toMatchObject(details)
  })

  it('moves an exam that was rescheduled, unless the user refuses', () => {
    const data = saved({
      exams: { moedA: '2027-02-01', moedAStart: '09:00', moedAEnd: '12:00', moedB: '' },
    })
    const imported = course({ matches: [entry('02340247')] })
    const moved = importOne(data, imported)
    // The hours belonged to the old date.
    expect(moved.course.exams).toEqual({ ...NO_EXAMS, moedA: '2027-02-07', moedB: '2027-03-07' })
    expect(moved.report.questions).toMatchObject([
      { kind: 'moveExam', moed: 'A', from: '2027-02-01', to: '2027-02-07', answer: true },
    ])
    const id = moved.report.questions[0]!.id
    const stays = importOne(data, imported, { answers: { [id]: false } })
    expect(stays.course.exams).toMatchObject({ moedA: '2027-02-01', moedAStart: '09:00' })
  })
})

describe('applyImport — an exam of another semester', () => {
  const none = { ...entry('02340247'), exams: NO_EXAMS }
  const data = saved({ number: '02340247', exams: { moedA: '2026-07-05', moedAStart: '09:00' } })

  it('is removed when the catalog has that date elsewhere, unless the user refuses', () => {
    const imported = course({
      matches: [none],
      strayExams: [{ date: '2026-07-05', certain: true }],
    })
    const removed = importOne(data, imported)
    expect(removed.course.exams).toMatchObject({ moedA: '', moedAStart: '' })
    const [question] = removed.report.questions
    expect(question).toMatchObject({ kind: 'removeExam', moed: 'A', answer: true })
    const kept = importOne(data, imported, { answers: { [question!.id]: false } })
    expect(kept.course.exams).toMatchObject({ moedA: '2026-07-05', moedAStart: '09:00' })
  })

  it('stays unless the user agrees when the date is only unlikely', () => {
    const strayExams = [{ date: '2026-07-05', certain: false }]
    const { report, course: kept } = importOne(data, course({ matches: [none], strayExams }))
    expect(report.questions).toMatchObject([{ kind: 'removeExam', answer: false }])
    expect(kept.exams.moedA).toBe('2026-07-05')
  })

  it('is not asked about when the date has changed since', () => {
    const strayExams = [{ date: '2026-07-06', certain: true }]
    expect(importOne(data, course({ matches: [none], strayExams })).report.questions).toEqual([])
  })
})

describe('applyImport — on two devices', () => {
  it('gives the same classes the same ids', () => {
    const classes = [
      lecture(0, '10:30'),
      lecture(3, '10:30', { type: 'other', title: 'יוגה', number: '' }),
    ]
    const ids = () =>
      importOne(makeData(), course({ classes })).course.schedule.map((slot) => slot.id)
    expect(ids()).toEqual(ids())
    expect(new Set(ids()).size).toBe(2)
  })

  it('gives every class of a course its own id', () => {
    // A lecture that meets twice a week has one number.
    const classes = [lecture(0, '10:30'), lecture(3, '10:30')]
    const slots = importOne(makeData(), course({ classes })).course.schedule
    expect(new Set(slots.map((slot) => slot.id)).size).toBe(2)
    expect(slots.every((slot) => scheduleSlotSchema.safeParse(slot).success)).toBe(true)
  })
})

describe('applyImports', () => {
  it('applies one semester after another without touching its input', () => {
    const data = saved({})
    const copy = structuredClone(data)
    const spring = winter([course()], { name: 'Spring 2027', term: '2026-201' })
    const { data: next, reports } = applyImports(data, [winter([course({ name: 'ב' })]), spring])
    expect(next.semesters.map((s) => s.courses.length)).toEqual([2, 1])
    expect(reports.map((r) => r.created)).toEqual([false, true])
    expect(data).toEqual(copy)
  })
})

describe('midterms', () => {
  const midterm = (more: object = {}) => ({
    moed: 'A' as const,
    date: '2026-12-22',
    start: '18:30',
    end: '20:30',
    note: '',
    ...more,
  })
  const withMidterms = (...midterms: ReturnType<typeof midterm>[]) =>
    winter([course({ number: '02340247', matches: [{ ...entry('02340247'), midterms }] })])
  const midtermsOf = (data: AppData) => data.semesters[0]!.courses[0]!.midterms

  it('saves the published midterms and reports them', () => {
    const { data, report } = applyImport(saved({}), withMidterms(midterm()))
    expect(midtermsOf(data)).toEqual([{ id: 'A', ...midterm() }])
    expect(report.courses[0]?.addedMidterms).toMatchObject([{ moed: 'A', date: '2026-12-22' }])
  })

  it('changes nothing when imported again', () => {
    const { data } = applyImport(saved({}), withMidterms(midterm()))
    expect(applyImport(data, withMidterms(midterm())).data).toBe(data)
  })

  it('asks before it moves a midterm, and keeps the saved one on no', () => {
    const { data } = applyImport(saved({}), withMidterms(midterm()))
    const moved = withMidterms(midterm({ date: '2026-12-29' }))
    const yes = applyImport(data, moved)
    expect(midtermsOf(yes.data)).toMatchObject([{ id: 'A', date: '2026-12-29' }])
    const question = yes.report.courses[0]!.questions[0]!
    expect(question).toMatchObject({ kind: 'moveMidterm', from: '2026-12-22', to: '2026-12-29' })
    const no = applyImport(data, moved, { answers: { [question.id]: false } })
    expect(midtermsOf(no.data)).toMatchObject([{ date: '2026-12-22' }])
  })

  it('does not add a midterm the user already typed in for that day', () => {
    const own = { id: 'mine', moed: 'A', date: '2026-12-22' }
    const { data } = applyImport(saved({ midterms: [own] }), withMidterms(midterm()))
    expect(midtermsOf(data)).toMatchObject([{ id: 'mine', start: '18:30', end: '20:30' }])
  })

  it('prefers the sitting for everybody, else keeps the note about who it is for', () => {
    const limited = midterm({ date: '2026-12-20', note: 'לקבוצת אשכול הנדסה בלבד' })
    const both = applyImport(saved({}), withMidterms(limited, midterm()))
    expect(midtermsOf(both.data)).toMatchObject([{ date: '2026-12-22' }])
    const only = applyImport(saved({}), withMidterms(limited))
    expect(midtermsOf(only.data)).toMatchObject([{ date: '2026-12-20', note: limited.note }])
  })
})
