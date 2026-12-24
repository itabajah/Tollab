import { semesterSchema } from '@/domain/model'
import moodleText from './__fixtures__/moodle.ics?raw'
import calendarText from './__fixtures__/cheesefork-winter-2026.ics?raw'
import catalogRaw from './__fixtures__/catalog-2026-200.json?raw'
import datesRaw from './__fixtures__/semester-dates.json?raw'
import { createCatalogSource, parseSemesterDates } from './catalogSource'
import {
  ImportReadError,
  calendarFolder,
  fetchCalendar,
  icsFileName,
  readCalendar,
  readCalendarRange,
  readCatalogFor,
  type RangeProgress,
} from './readImport'

const BASE = 'https://data.test/'
const LINK = 'https://files.cheesefork.cf/me/winter-2026-2027.ics'

/** Serves files by the end of their address, also through a proxy; anything else is a 404. */
const serve = (files: Record<string, string>) =>
  vi.fn(async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input))
    const file = Object.keys(files).find((name) => url.endsWith(name))
    return file ? new Response(files[file]) : new Response('', { status: 404 })
  })

const TECHNION = {
  'last_semesters.json': '[{"year":2026,"semester":200}]',
  'courses_2026_200.json': catalogRaw,
  'latest.json': datesRaw,
}
const sourceOf = (files: Record<string, string>) => {
  const fetchImpl = serve(files)
  return { fetchImpl, source: createCatalogSource({ fetchImpl, baseUrl: BASE }) }
}

const calendarOf = (summary: string, day = '20260315', name = '') =>
  [
    'BEGIN:VCALENDAR',
    ...(name ? [`NAME:${name}`] : []),
    'BEGIN:VEVENT',
    `SUMMARY:${summary}`,
    `DTSTART:${day}T103000`,
    `DTEND:${day}T123000`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

describe('readCalendar', () => {
  it('does not take homework from a Moodle file for classes', async () => {
    await expect(readCalendar(moodleText, 'x', sourceOf({}).source)).rejects.toThrow(
      'Open it with the Moodle import',
    )
  })

  it('reads a real calendar and finds each course in its own semester', async () => {
    const semester = await readCalendar(calendarText, 'Spring 2020', sourceOf(TECHNION).source)
    expect(semester).toMatchObject({
      name: 'Winter 2026-2027',
      term: '2026-200',
      datesAreOfficial: true,
    })
    expect(semester.courses.map((c) => [c.name, c.isCourse, c.matches.map((m) => m.number)]))
      // Two courses are called מערכות הפעלה; the classes show which one it is.
      .toEqual([
        ['מערכות הפעלה', true, ['02340123']],
        ['אלגוריתמים 1', true, ['02340247']],
        ["אלגברה א'", true, ['01040066']],
        ['תכן מכני 1מ', true, ['00340054']],
        ['חינוך גופני - כושר בנים', true, ['03940800']],
        ['עבודה', false, []],
      ])
  })

  it('uses the dates in the file when none are published', async () => {
    const { source } = sourceOf({})
    const semester = await readCalendar(calendarText, '', source)
    expect(semester).toMatchObject({
      datesAreOfficial: false,
      dates: { startDate: '2026-10-28', endDate: '2027-01-28' },
    })
    expect(semester.courses.every((c) => c.matches.length === 0)).toBe(true)
  })

  it('takes details, but no dates, from another semester', async () => {
    const { source } = sourceOf(TECHNION)
    const text = calendarOf('הרצאה 10 - אלגוריתמים 1', '20270401', 'אביב 2027')
    const [match] = (await readCalendar(text, '', source)).courses[0]!.matches
    expect(match).toMatchObject({ number: '02340247', exams: { moedA: '' }, midterms: [] })
    expect(match?.points).not.toBe('')
  })

  it('names the semester by its file, else by the fallback', async () => {
    const { source } = sourceOf({})
    const name = async (text: string, fallback: string) =>
      (await readCalendar(text, fallback, source)).name
    expect(await name(calendarOf('הרצאה - א', '20260315', 'קיץ 2025'), 'Spring 2026')).toBe(
      'Summer 2025',
    )
    expect(await name(calendarOf('הרצאה - א'), 'אביב 2026')).toBe('Spring 2026')
    expect(await name(calendarOf('הרצאה - א'), ' ')).toBe('Imported Semester')
  })

  it('refuses a file that is not a calendar', async () => {
    await expect(readCalendar('<html>', '', sourceOf({}).source)).rejects.toThrow(ImportReadError)
  })
})

describe('readCatalogFor', () => {
  const semester = (name: string) =>
    semesterSchema.parse({
      id: 's1',
      name,
      courses: [{ id: 'c1', name: 'Algorithms', number: '234247', color: '' }],
    })

  it('looks the saved courses up in their own semester', async () => {
    const read = await readCatalogFor(semester('Winter 2026-2027'), sourceOf(TECHNION).source)
    expect(read).toMatchObject({
      term: '2026-200',
      courses: [
        {
          key: 'c1',
          classes: [],
          matches: [{ number: '02340247', exams: { moedA: '2027-02-07' } }],
        },
      ],
    })
    expect(read.dates).not.toBeNull()
  })

  it('finds the right course when the old Tollab saved another one’s number', async () => {
    const { source } = sourceOf(TECHNION)
    const classes = (await source.term({ year: 2026, semester: 200 })).get('02340123')!.classes
    const read = await readCatalogFor(
      semesterSchema.parse({
        id: 's1',
        name: 'Winter 2026-2027',
        courses: [
          {
            id: 'c1',
            name: 'מערכות הפעלה',
            number: '01040823',
            color: '',
            schedule: classes.slice(0, 2).map(({ day, start, end }) => ({ day, start, end })),
          },
        ],
      }),
      source,
    )
    expect(read.courses[0]!.matches.map((m) => m.number)).toEqual(['02340123'])
    expect(read.courses[0]!.lookalikes!.map((m) => m.number).sort()).toEqual([
      '01040823',
      '02340123',
    ])
  })

  it('leaves a number of another semester that only this name explains', async () => {
    const spring = JSON.parse(catalogRaw).filter(
      (item: { general: Record<string, string> }) => item.general['מספר מקצוע'] !== '01040823',
    )
    const { source } = sourceOf({ ...TECHNION, 'courses_2026_201.json': JSON.stringify(spring) })
    const read = await readCatalogFor(
      semesterSchema.parse({
        id: 's1',
        name: 'Spring 2027',
        courses: [{ id: 'c1', name: 'מערכות הפעלה', number: '01040823', color: '' }],
      }),
      source,
    )
    expect(read.courses[0]!.matches).toMatchObject([
      { number: '02340123', exams: { moedA: '2027-02-17' } },
    ])
  })

  it('finds exam dates that were taken from another semester', async () => {
    // The spring lists no exams for this course, and one for another.
    const spring = JSON.parse(catalogRaw).map((item: { general: Record<string, string> }) => ({
      ...item,
      general: {
        ...item.general,
        ...(item.general['מספר מקצוע'] === '02340247'
          ? { 'מועד א': '', 'מועד ב': '' }
          : { 'מועד א': '05-07-2027', 'מועד ב': '20-09-2027' }),
      },
    }))
    const { source } = sourceOf({ ...TECHNION, 'courses_2026_201.json': JSON.stringify(spring) })
    const strays = async (exams: object) => {
      const course = { id: 'c1', name: 'Algorithms', number: '234247', color: '', exams }
      const saved = semesterSchema.parse({ id: 's1', name: 'Spring 2027', courses: [course] })
      return (await readCatalogFor(saved, source)).courses[0]!.strayExams
    }
    // As the winter has it, then only too early, then one the student may have typed.
    expect(await strays({ moedA: '2027-02-07', moedB: '2027-03-01' })).toEqual([
      { date: '2027-02-07', certain: true },
      { date: '2027-03-01', certain: false },
    ])
    expect(await strays({ moedA: '2027-07-20' })).toEqual([])
    expect(await strays({})).toEqual([])
  })

  it('has no dates for a semester without a season and year', async () => {
    const read = await readCatalogFor(semester('Exchange'), sourceOf(TECHNION).source)
    expect(read).toMatchObject({
      term: '',
      dates: null,
      courses: [{ matches: [{ number: '02340247', exams: { moedA: '' } }] }],
    })
  })
})

describe('createCatalogSource', () => {
  it('downloads each file once', async () => {
    const { source, fetchImpl } = sourceOf(TECHNION)
    await Promise.all([
      source.recent(),
      source.recent(),
      source.term({ year: 2026, semester: 200 }),
    ])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

describe('parseSemesterDates', () => {
  const winter = { year: 2026, semester: 200 }

  it('reads the published dates', () => {
    expect(parseSemesterDates(JSON.parse(datesRaw), winter)).toMatchObject({
      startDate: expect.stringMatching(/^2026-1\d-\d\d$/),
      endDate: expect.stringMatching(/^2027-0\d-\d\d$/),
    })
  })

  it.each([
    ['nothing', null],
    ['no such semester', {}],
    ['a semester of the wrong shape', { '202601': 'soon' }],
    ['a semester without dates', { '202601': { startDate: null, endDate: null, daysOff: [] } }],
  ])('returns null for %s', (_, raw) => {
    expect(parseSemesterDates(raw, winter)).toBeNull()
  })

  it('drops what is not a date', () => {
    const raw = {
      '202601': { startDate: '2026-10-25', endDate: null, daysOff: ['x', '2026-12-09'] },
    }
    expect(parseSemesterDates(raw, winter)).toEqual({
      startDate: '2026-10-25',
      endDate: '',
      daysOff: ['2026-12-09'],
    })
  })
})

describe('fetchCalendar', () => {
  it('skips a proxy that answers with its own page', async () => {
    const answers = ['<html>please get an API key</html>', calendarText]
    const fetchImpl = vi.fn(async () => new Response(answers.shift()))
    const text = await fetchCalendar(LINK, { fetchImpl, delayFn: async () => {} })
    expect(text).toContain('BEGIN:VCALENDAR')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('fails when no proxy has the calendar', async () => {
    const options = { fetchImpl: serve({}), delayFn: async () => {} }
    await expect(fetchCalendar(LINK, options)).rejects.toThrow()
  })
})

describe('readCalendarRange', () => {
  const range = (files: Record<string, string>, onProgress?: (p: RangeProgress) => void) =>
    readCalendarRange(
      LINK,
      { season: 'Winter', year: 2024 },
      { season: 'Summer', year: 2025 },
      sourceOf({}).source,
      { fetchImpl: serve(files), delayFn: async () => {}, ...(onProgress && { onProgress }) },
    )

  it('reads each semester and names the missing and empty ones', async () => {
    const seen: RangeProgress[] = []
    const result = await range(
      {
        'winter-2024-2025.ics': calendarOf('הרצאה - א'),
        'summer-2025.ics': 'BEGIN:VCALENDAR\r\nEND:VCALENDAR',
      },
      (p) => seen.push(p),
    )
    expect(result.semesters.map((s) => s.name)).toEqual(['Winter 2024-2025'])
    expect(result.skipped).toEqual(['Spring 2025', 'Summer 2025'])
    expect(seen.map((p) => [p.completed, p.total, p.current])).toEqual([
      [0, 3, 'Winter 2024-2025'],
      [1, 3, 'Spring 2025'],
      [2, 3, 'Summer 2025'],
    ])
  })

  it('refuses a link that is not a file, and a range that runs backwards', async () => {
    const { source } = sourceOf({})
    const winter = { season: 'Winter', year: 2025 } as const
    const summer = { season: 'Summer', year: 2025 } as const
    const folder = 'https://files.cheesefork.cf/me/'
    await expect(readCalendarRange(folder, winter, winter, source)).rejects.toThrow(ImportReadError)
    await expect(readCalendarRange(LINK, winter, summer, source)).rejects.toThrow(ImportReadError)
  })
})

describe('file names', () => {
  it('finds the folder of a link', () => {
    expect(calendarFolder(LINK)).toBe('https://files.cheesefork.cf/me/')
    expect(calendarFolder('https://files.cheesefork.cf/me/')).toBeNull()
  })

  it('builds Cheesefork’s names, winter spanning two years', () => {
    expect(icsFileName({ season: 'Winter', year: 2024 })).toBe('winter-2024-2025.ics')
    expect(icsFileName({ season: 'Spring', year: 2025 })).toBe('spring-2025.ics')
  })
})
