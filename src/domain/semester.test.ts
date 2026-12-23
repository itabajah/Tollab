import {
  buildSemesterRange,
  compareSemesters,
  createSemester,
  extractYear,
  hasClassesOn,
  generateSemesterOptions,
  seasonValue,
  semesterOrdinal,
  semesterPhase,
  semesterTerm,
  sortSemesters,
} from './semester'

describe('extractYear', () => {
  it('finds the first 4-digit year in a name', () => {
    expect(extractYear('Winter 2024-2025')).toBe(2024)
    expect(extractYear('Spring 2025')).toBe(2025)
    expect(extractYear('no year here')).toBe(0)
  })
})

describe('seasonValue', () => {
  it('ranks winter > summer > spring, in English and Hebrew', () => {
    expect(seasonValue('Winter 2024-2025')).toBe(3)
    expect(seasonValue('Summer 2024')).toBe(2)
    expect(seasonValue('Spring 2024')).toBe(1)
    expect(seasonValue('חורף תשפ"ה 2024')).toBe(3)
    expect(seasonValue('קיץ 2024')).toBe(2)
    expect(seasonValue('אביב 2024')).toBe(1)
    expect(seasonValue('Custom name')).toBe(0)
  })
})

describe('compareSemesters / sortSemesters', () => {
  it('sorts newest first: by year desc, then winter > summer > spring', () => {
    const names = ['Spring 2024', 'Winter 2024-2025', 'Summer 2024', 'Spring 2025']
    const sorted = sortSemesters(names.map((name, i) => ({ id: `s${i}`, name }))).map((s) => s.name)
    expect(sorted).toEqual(['Spring 2025', 'Winter 2024-2025', 'Summer 2024', 'Spring 2024'])
  })

  it('is stable comparator output for identical names', () => {
    expect(compareSemesters({ name: 'Spring 2025' }, { name: 'Spring 2025' })).toBe(0)
  })
})

describe('generateSemesterOptions', () => {
  it('generates 9 options: 3 seasons × (prev, current, next year), winter spanning years', () => {
    const options = generateSemesterOptions(new Date('2026-07-04'))
    expect(options).toHaveLength(9)
    expect(options).toContain('Winter 2025-2026')
    expect(options).toContain('Winter 2026-2027')
    expect(options).toContain('Spring 2027')
    expect(options).toContain('Summer 2025')
    expect(options[0]).toBe('Winter 2025-2026')
  })
})

describe('buildSemesterRange', () => {
  it('lists semesters chronologically across a year boundary (inclusive)', () => {
    const range = buildSemesterRange(
      { season: 'Winter', year: 2024 },
      { season: 'Spring', year: 2025 },
    )
    expect(range).toEqual([
      { season: 'Winter', year: 2024 },
      { season: 'Spring', year: 2025 },
    ])
  })

  it('covers one academic year, winter to summer', () => {
    const range = buildSemesterRange(
      { season: 'Winter', year: 2024 },
      { season: 'Summer', year: 2025 },
    )
    expect(range).toEqual([
      { season: 'Winter', year: 2024 },
      { season: 'Spring', year: 2025 },
      { season: 'Summer', year: 2025 },
    ])
  })

  it('accepts a range from spring to the winter that starts the same year', () => {
    const range = buildSemesterRange(
      { season: 'Spring', year: 2024 },
      { season: 'Winter', year: 2024 },
    )
    expect(range).toEqual([
      { season: 'Spring', year: 2024 },
      { season: 'Summer', year: 2024 },
      { season: 'Winter', year: 2024 },
    ])
  })

  it('returns a single entry when start equals end', () => {
    expect(
      buildSemesterRange({ season: 'Summer', year: 2025 }, { season: 'Summer', year: 2025 }),
    ).toEqual([{ season: 'Summer', year: 2025 }])
  })

  it('returns [] when start is after end', () => {
    expect(
      buildSemesterRange({ season: 'Winter', year: 2025 }, { season: 'Summer', year: 2025 }),
    ).toEqual([])
  })

  it('orders seasons chronologically (Spring < Summer < Winter) within a year number', () => {
    expect(semesterOrdinal({ season: 'Spring', year: 2025 })).toBeLessThan(
      semesterOrdinal({ season: 'Summer', year: 2025 }),
    )
    expect(semesterOrdinal({ season: 'Summer', year: 2025 })).toBeLessThan(
      semesterOrdinal({ season: 'Winter', year: 2025 }),
    )
  })
})

describe('semesterPhase', () => {
  const day = (ymd: string) => new Date(`${ymd}T12:00:00`)

  it.each([
    ['Winter 2026-2027', '2026-09-01', 'before'],
    ['Winter 2026-2027', '2026-12-23', 'running'],
    ['חורף 2026-2027', '2027-01-20', 'running'],
    ['Winter 2026-2027', '2027-04-10', 'over'],
    ['Spring 2026', '2026-02-01', 'before'],
    ['Spring 2026', '2026-05-01', 'running'],
    ['Spring 2026', '2026-12-23', 'over'],
    ['Summer 2026', '2026-10-20', 'running'],
    ['Summer 2026', '2026-11-01', 'over'],
  ])('%s on %s is %s', (name, ymd, phase) => {
    expect(semesterPhase(name, day(ymd))).toBe(phase)
  })

  it('counts a semester as running when its name gives no dates', () => {
    expect(semesterPhase('Exchange', day('2026-12-23'))).toBe('running')
  })
})

describe('createSemester', () => {
  it('creates a semester with defaults', () => {
    const s = createSemester('Winter 2026-2027', 'sem1')
    expect(s.id).toBe('sem1')
    expect(s.name).toBe('Winter 2026-2027')
    expect(s.courses).toEqual([])
    expect(s.calendarSettings).toEqual({
      startHour: 8,
      endHour: 20,
      visibleDays: [0, 1, 2, 3, 4, 5],
    })
    expect(s.examViewMode).toBe('auto')
  })
})

describe('semesterTerm', () => {
  it('uses the saved term, else works it out from the name', () => {
    const term = (name: string, saved = '') => semesterTerm({ name, term: saved })
    expect(term('Winter 2026-2027')).toBe('2026-200')
    expect(term('Spring 2027')).toBe('2026-201')
    expect(term('קיץ 2027')).toBe('2026-202')
    expect(term('Exchange', '2025-201')).toBe('2025-201')
    expect(term('Exchange 2027')).toBeNull()
    expect(term('Spring')).toBeNull()
  })
})

describe('hasClassesOn', () => {
  const semester = { startDate: '2026-10-25', endDate: '2027-01-24', daysOff: ['2026-12-10'] }

  it('covers the first to the last day of classes, without days off', () => {
    expect(hasClassesOn(semester, '2026-10-24')).toBe(false)
    expect(hasClassesOn(semester, '2026-10-25')).toBe(true)
    expect(hasClassesOn(semester, '2026-12-10')).toBe(false)
    expect(hasClassesOn(semester, '2027-01-24')).toBe(true)
    expect(hasClassesOn(semester, '2027-01-25')).toBe(false)
  })

  it('allows any date while the semester dates are unknown', () => {
    expect(hasClassesOn({ startDate: '', endDate: '', daysOff: [] }, '1999-01-01')).toBe(true)
  })
})
