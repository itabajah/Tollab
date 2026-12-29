import catalogRaw from './__fixtures__/technion-catalog.json?raw'
import winterRaw from './__fixtures__/catalog-2026-200.json?raw'
import lastSemestersRaw from './__fixtures__/last-semesters.json?raw'
import {
  TECHNION_SAP_BASE_URL,
  catalogTermOf,
  catalogUrls,
  matchCatalog,
  parseCatalog,
  parseLastSemesters,
  withoutDates,
  type CatalogEntry,
} from './catalog'

const catalog = parseCatalog(JSON.parse(catalogRaw))

const entryOf = (key: string): CatalogEntry => {
  const entry = catalog.get(key)
  if (!entry) throw new Error(`catalog entry not found: ${key}`)
  return entry
}

const winter = parseCatalog(JSON.parse(winterRaw))

describe('parseCatalog', () => {
  it('keys entries by digit-stripped course number and skips numberless items', () => {
    expect([...catalog.keys()]).toEqual(['02340247', '02340123', '01040031'])
  })

  it('maps all Hebrew fields of a full entry, extracting the date from exam values with times', () => {
    expect(entryOf('02340247')).toEqual({
      number: '02340247',
      name: 'אלגוריתמים 1',
      points: '3.0',
      lecturer: "פרופ' יובל רבני",
      faculty: 'מדעי המחשב',
      syllabus: 'עקרונות בתכנון וניתוח של אלגוריתמים: חמדנות, תכנות דינמי, זרימה ברשתות.',
      exams: {
        moedA: '2026-07-13',
        moedAStart: '',
        moedAEnd: '',
        moedB: '2026-08-10',
        moedBStart: '',
        moedBEnd: '',
      },
      examNotes: { A: '', B: '' },
      midterms: [],
      prerequisites: '',
      corequisites: '',
      noExtraCredit: [],
      notes: '',
      classes: [],
    })
  })

  it('converts bare dd-MM-yyyy exam dates and leaves absent fields empty', () => {
    const entry = entryOf('02340123')
    expect(entry.exams.moedA).toBe('2026-07-05')
    expect(entry.exams.moedB).toBe('')
    expect(entry.syllabus).toBe('')
  })

  it('yields empty strings for non-date exam text and missing lecturer', () => {
    const entry = entryOf('01040031')
    expect(entry.exams.moedB).toBe('')
    expect(entry.exams.moedA).toBe('')
    expect(entry.lecturer).toBe('')
  })

  it('returns an empty map for non-array input', () => {
    expect(parseCatalog(null).size).toBe(0)
    expect(parseCatalog({ courses: [] }).size).toBe(0)
    expect(parseCatalog('[]').size).toBe(0)
  })

  it('skips primitive and array items', () => {
    expect(parseCatalog([42, 'מקצוע', null, [1, 2]]).size).toBe(0)
  })

  it('accepts flat items carrying the Hebrew keys directly', () => {
    const flat = parseCatalog([{ 'מספר מקצוע': '00970003', 'שם מקצוע': 'פיזיקה 1' }])
    expect(flat.get('00970003')?.name).toBe('פיזיקה 1')
  })

  it('coerces numeric field values to strings', () => {
    const parsed = parseCatalog([
      { general: { 'מספר מקצוע': '00940412', 'שם מקצוע': 'הסתברות', נקודות: 3.5 } },
    ])
    expect(parsed.get('00940412')?.points).toBe('3.5')
  })

  it('strips non-digits from the key but keeps the raw number on the entry', () => {
    const parsed = parseCatalog([{ general: { 'מספר מקצוע': '0234-0247', 'שם מקצוע': 'א' } }])
    expect(parsed.get('02340247')?.number).toBe('0234-0247')
  })

  it('extracts a date embedded in surrounding Hebrew text', () => {
    const parsed = parseCatalog([
      {
        general: {
          'מספר מקצוע': '00000001',
          'מועד א': "בתאריך 13-07-2026 יום ב' משעה 09:00",
          'מועד ב': '10.08.2026 13:00',
        },
      },
    ])
    expect(parsed.get('00000001')?.exams.moedA).toBe('2026-07-13')
    expect(parsed.get('00000001')?.exams.moedB).toBe('2026-08-10')
  })
})

describe('parseCatalog — real extracts', () => {
  it('reads exam hours and midterms', () => {
    expect(winter.get('02340247')).toMatchObject({
      exams: { moedA: '2027-02-07', moedB: '2027-03-07' },
      midterms: [
        { moed: 'A', date: '2026-12-08', start: '17:30', end: '19:30' },
        { moed: 'B', date: '2027-01-06', start: '17:30', end: '19:30' },
      ],
    })
  })

  it('uses the exam that is for everybody', () => {
    expect(winter.get('00340054')?.exams).toMatchObject({
      moedA: '2027-02-18',
      moedB: '2027-03-26',
    })
  })

  it('reads the classes of each group', () => {
    expect(winter.get('02340123')?.classes[0]).toMatchObject({
      type: expect.any(String),
      group: '11',
      room: expect.stringMatching(/\S/),
      start: expect.stringMatching(/^\d\d:\d\d$/),
    })
  })
})

describe('matchCatalog', () => {
  const numbers = (course: Parameters<typeof matchCatalog>[1], from = catalog) =>
    matchCatalog(from, course).map((entry) => entry.number)

  it.each(['02340247', '0234-0247', '2340247', '234247'])('finds number %s', (number) => {
    expect(numbers({ number, name: 'שם אחר' })).toEqual(['02340247'])
  })

  it('never matches on part of a number or a name', () => {
    expect(numbers({ number: '40247', name: '' })).toEqual([])
    expect(numbers({ number: '', name: 'אלגוריתמים' })).toEqual([])
    expect(numbers({ number: '', name: '   ' })).toEqual([])
  })

  it('does not take a course of the same name when the number is another one', () => {
    expect(numbers({ number: '999999', name: 'אלגוריתמים 1' })).toEqual([])
  })

  it('compares whole names, ignoring case and spacing', () => {
    const inline = parseCatalog([{ 'מספר מקצוע': '1', 'שם מקצוע': 'Linear Algebra 1' }])
    expect(numbers({ number: '', name: 'linear  algebra 1' }, inline)).toEqual(['1'])
  })

  it('returns every course that shares the name', () => {
    expect(numbers({ number: '', name: 'מערכות הפעלה' }, winter).sort()).toEqual([
      '01040823',
      '02340123',
    ])
  })

  it('trusts no number that a course of the same name can have had by mistake', () => {
    const saved = { number: '01040823', name: 'מערכות הפעלה' }
    const right = winter.get('02340123')!
    expect(numbers(saved, winter)).toEqual(['01040823', '02340123'])
    expect(numbers({ ...saved, classes: right.classes }, winter)).toEqual(['02340123'])
    expect(numbers({ ...saved, exams: right.exams }, winter)).toEqual(['02340123'])
  })

  it('tells them apart by their classes', () => {
    const own = winter.get('02340123')!.classes
    expect(numbers({ number: '', name: 'מערכות הפעלה', classes: own }, winter)).toEqual([
      '02340123',
    ])
  })
})

describe('withoutDates', () => {
  it('keeps the details only', () => {
    expect(withoutDates(entryOf('02340247'))).toMatchObject({
      points: '3.0',
      exams: { moedA: '', moedB: '' },
      midterms: [],
      classes: [],
    })
  })
})

describe('examNotes', () => {
  const notes = (value: string) =>
    [...parseCatalog([{ general: { 'מספר מקצוע': '1', 'מועד א': value } }]).values()][0]!.examNotes
      .A

  it('names who a date is for only when there is none for everybody', () => {
    expect(notes('11-02-2027 (עבור סטודנטים בינ"ל בלבד)')).toBe('עבור סטודנטים בינ"ל בלבד')
    expect(notes('18-02-2027\n11-02-2027 (עבור סטודנטים בינ"ל בלבד)')).toBe('')
  })
})

describe('exam values with several lines', () => {
  const moedA = (value: string) =>
    parseCatalog([{ 'מספר מקצוע': '1', 'מועד א': value }]).get('1')?.exams.moedA

  it('skips a sitting that is only for some students when there is another', () => {
    expect(moedA('11-02-2027 (עבור סטודנטים בינ"ל בלבד)\n18-02-2027')).toBe('2027-02-18')
    expect(moedA('18-02-2027\n11-02-2027 (עבור סטודנטים בינ"ל בלבד)')).toBe('2027-02-18')
  })

  it('uses a restricted sitting when it is the only one', () => {
    expect(moedA('02-02-2027 (עבור סטודנטים בינ"ל בלבד)')).toBe('2027-02-02')
  })
})

describe('catalogTermOf', () => {
  it.each([
    ['Winter 2025-2026', 2025, 200],
    ['Spring 2026', 2025, 201],
    ['קיץ 2026', 2025, 202],
  ])('files %s under %i-%i', (name, year, semester) => {
    expect(catalogTermOf({ name, term: '' })).toEqual({ year, semester })
  })

  it('knows no file for a name without a season or a year', () => {
    expect(catalogTermOf({ name: 'Exchange 2026', term: '' })).toBeNull()
    expect(catalogTermOf({ name: 'Spring', term: '' })).toBeNull()
  })
})

describe('catalogUrls', () => {
  it('builds the legacy file URLs from a base with a trailing slash', () => {
    expect(catalogUrls('https://example.test/data/', 2026, 201)).toEqual({
      lastSemesters: 'https://example.test/data/last_semesters.json',
      courses: 'https://example.test/data/courses_2026_201.json',
    })
  })

  it('adds the missing trailing slash', () => {
    expect(catalogUrls('https://example.test/data', 2025, 200).courses).toBe(
      'https://example.test/data/courses_2025_200.json',
    )
  })

  it('exposes the legacy Technion SAP base URL', () => {
    expect(TECHNION_SAP_BASE_URL).toBe(
      'https://raw.githubusercontent.com/michael-maltsev/technion-sap-info-fetcher/gh-pages/',
    )
    expect(catalogUrls(TECHNION_SAP_BASE_URL, 2026, 201).lastSemesters).toBe(
      `${TECHNION_SAP_BASE_URL}last_semesters.json`,
    )
  })
})

describe('parseLastSemesters', () => {
  it('parses the fixture into year/semester refs', () => {
    expect(parseLastSemesters(JSON.parse(lastSemestersRaw))).toEqual([
      { year: 2026, semester: 201 },
      { year: 2025, semester: 200 },
      { year: 2025, semester: 202 },
    ])
  })

  it('skips malformed entries and coerces numeric strings', () => {
    const refs = parseLastSemesters([
      { year: 2025 },
      { semester: 200 },
      null,
      'x',
      { year: '2024', semester: '202' },
      { year: 2023, semester: 202 },
      { year: '', semester: 200 },
    ])
    expect(refs).toEqual([
      { year: 2024, semester: 202 },
      { year: 2023, semester: 202 },
    ])
  })

  it('returns an empty list for non-array input', () => {
    expect(parseLastSemesters(null)).toEqual([])
    expect(parseLastSemesters({ year: 2025, semester: 200 })).toEqual([])
  })

  it('feeds catalogUrls for each fetched semester', () => {
    const refs = parseLastSemesters(JSON.parse(lastSemestersRaw))
    const urls = refs.map(
      (ref) => catalogUrls(TECHNION_SAP_BASE_URL, ref.year, ref.semester).courses,
    )
    expect(urls).toEqual([
      `${TECHNION_SAP_BASE_URL}courses_2026_201.json`,
      `${TECHNION_SAP_BASE_URL}courses_2025_200.json`,
      `${TECHNION_SAP_BASE_URL}courses_2025_202.json`,
    ])
  })
})
