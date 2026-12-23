import { courseSchema, semesterSchema, type Semester } from '@/domain/model'
import {
  annotateExamStates,
  collectExams,
  getExamWindow,
  hideExam,
  isExamSeason,
  roadmapStops,
  restoreExam,
  validateCustomExam,
  type AnnotatedExamNode,
  type ExamNode,
} from './examMode'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeCourse(
  id: string,
  name: string,
  moedA = '',
  moedB = '',
  color = 'hsl(200, 45%, 50%)',
) {
  return courseSchema.parse({ id, name, color, exams: { moedA, moedB } })
}

function makeSemester(over: Record<string, unknown> = {}): Semester {
  return semesterSchema.parse({ id: 's1', name: 'Spring 2026', ...over })
}

function bareNode(id: string, date: string, over: Partial<ExamNode> = {}): ExamNode {
  return {
    id,
    kind: 'course',
    courseId: 'c1',
    name: 'Calculus',
    label: 'Moed A',
    date,
    color: '#3b82f6',
    moed: 'A',
    midtermId: null,
    start: '',
    end: '',
    ...over,
  }
}

// ---------------------------------------------------------------------------
// collectExams
// ---------------------------------------------------------------------------

describe('collectExams', () => {
  it('builds course nodes from moed A/B dates with derived ids and labels', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Calculus', '2026-02-05', '2026-03-01')],
    })
    const nodes = collectExams(semester)
    expect(nodes).toHaveLength(2)
    expect(nodes[0]).toEqual({
      id: 'c1:A',
      kind: 'course',
      courseId: 'c1',
      name: 'Calculus',
      label: 'Moed A',
      date: '2026-02-05',
      color: 'hsl(200, 45%, 50%)',
      moed: 'A',
      midtermId: null,
      start: '',
      end: '',
    })
    expect(nodes[1]).toMatchObject({ id: 'c1:B', label: 'Moed B', moed: 'B', date: '2026-03-01' })
  })

  it('skips empty and coerced-away (impossible) course exam dates', () => {
    // An impossible course moed date (2026-02-31) is coerced to '' by the schema,
    // so collectExams produces no node for it. Impossible *custom*-exam dates are
    // rejected at parse time instead (see model.test.ts / customExamSchema).
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Calculus', '', '2026-02-31')],
    })
    expect(collectExams(semester)).toEqual([])
  })

  it('maps custom exams with kind custom, null courseId/moed, and verbatim label/color', () => {
    const semester = makeSemester({
      customExams: [{ id: 'x1', name: 'GRE', label: '', date: '2026-02-05', color: '' }],
    })
    const nodes = collectExams(semester)
    expect(nodes).toEqual([
      {
        id: 'x1',
        kind: 'custom',
        courseId: null,
        name: 'GRE',
        label: '',
        date: '2026-02-05',
        color: '',
        moed: null,
        midtermId: null,
        start: '',
        end: '',
      },
    ])
  })

  it('sorts ascending by date', () => {
    const semester = makeSemester({
      courses: [
        makeCourse('c1', 'Calculus', '2026-03-01', '2026-02-05'),
        makeCourse('c2', 'Physics', '2026-02-10'),
      ],
    })
    expect(collectExams(semester).map((n) => n.date)).toEqual([
      '2026-02-05',
      '2026-02-10',
      '2026-03-01',
    ])
  })

  it('breaks same-date ties with course exams before custom exams (even by name)', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Zebra Studies', '2026-02-10')],
      customExams: [{ id: 'x1', name: 'AAA Custom', label: '', date: '2026-02-10', color: '' }],
    })
    expect(collectExams(semester).map((n) => n.id)).toEqual(['c1:A', 'x1'])
  })

  it('breaks same-course same-date ties with Moed A before Moed B', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Calculus', '2026-02-15', '2026-02-15')],
    })
    expect(collectExams(semester).map((n) => n.id)).toEqual(['c1:A', 'c1:B'])
  })

  it('breaks remaining same-date ties by name', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Zeta', '2026-02-20'), makeCourse('c2', 'Alpha', '2026-02-20')],
    })
    expect(collectExams(semester).map((n) => n.name)).toEqual(['Alpha', 'Zeta'])
  })

  it('excludes hidden nodes by default and keeps them with includeHidden', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Calculus', '2026-02-05', '2026-02-10')],
      customExams: [{ id: 'x1', name: 'GRE', label: '', date: '2026-02-07', color: '' }],
      hiddenExamIds: ['c1:A', 'x1'],
    })
    expect(collectExams(semester).map((n) => n.id)).toEqual(['c1:B'])
    expect(collectExams(semester, { includeHidden: true }).map((n) => n.id)).toEqual([
      'c1:A',
      'x1',
      'c1:B',
    ])
  })

  it('filters by moed, excluding custom exams under A/B filters', () => {
    const semester = makeSemester({
      courses: [makeCourse('c1', 'Calculus', '2026-02-05', '2026-02-10')],
      customExams: [{ id: 'x1', name: 'GRE', label: '', date: '2026-02-07', color: '' }],
    })
    expect(collectExams(semester, { moedFilter: 'A' }).map((n) => n.id)).toEqual(['c1:A'])
    expect(collectExams(semester, { moedFilter: 'B' }).map((n) => n.id)).toEqual(['c1:B'])
    expect(collectExams(semester, { moedFilter: 'all' })).toHaveLength(3)
  })

  it('returns [] for a semester without exams', () => {
    expect(collectExams(makeSemester())).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// getExamWindow
// ---------------------------------------------------------------------------

describe('getExamWindow', () => {
  it('returns null for empty input', () => {
    expect(getExamWindow([])).toBeNull()
  })

  it('returns min/max dates even for unsorted input', () => {
    const nodes = [
      bareNode('a', '2026-02-10'),
      bareNode('b', '2026-02-01'),
      bareNode('c', '2026-02-20'),
    ]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-02-01', last: '2026-02-20' })
  })

  it('returns the same date as first and last for a single exam', () => {
    expect(getExamWindow([bareNode('a', '2026-02-10')])).toEqual({
      first: '2026-02-10',
      last: '2026-02-10',
    })
  })

  const exam = (courseId: string, moed: 'A' | 'B', date: string) =>
    bareNode(`${courseId}:${moed}`, date, { courseId, moed })
  const byHand = (date: string) =>
    bareNode(`x-${date}`, date, { kind: 'custom', courseId: null, moed: null })

  it('leaves out a midterm the user added', () => {
    const nodes = [byHand('2025-12-01'), exam('c1', 'A', '2026-02-05'), byHand('2026-02-12')]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-02-05', last: '2026-02-12' })
  })

  it('leaves out the exams of a course that ended mid-semester', () => {
    const nodes = [
      exam('half', 'A', '2025-11-26'),
      exam('half', 'B', '2025-12-02'),
      exam('c1', 'A', '2026-02-05'),
      exam('c1', 'B', '2026-03-05'),
    ]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-02-05', last: '2026-03-05' })
  })

  it('keeps Moed A and B of a course together however far apart they are', () => {
    const nodes = [
      exam('c1', 'A', '2026-01-30'),
      exam('c2', 'A', '2026-02-01'),
      exam('c1', 'B', '2026-03-20'),
    ]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-01-30', last: '2026-03-20' })
  })

  it('stretches for hand-added exams right before and after the period', () => {
    const nodes = [
      byHand('2026-01-12'),
      byHand('2026-01-24'),
      exam('c1', 'A', '2026-02-05'),
      byHand('2026-02-15'),
      byHand('2026-02-25'),
    ]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-01-12', last: '2026-02-25' })
  })

  it('uses hand-added exams when there are no others', () => {
    const nodes = [byHand('2025-12-01'), byHand('2026-02-05'), byHand('2026-02-12')]
    expect(getExamWindow(nodes)).toEqual({ first: '2026-02-05', last: '2026-02-12' })
  })
})

// ---------------------------------------------------------------------------
// annotateExamStates
// ---------------------------------------------------------------------------

describe('annotateExamStates', () => {
  const today = new Date(2026, 1, 10)

  it('assigns passed/today/upcoming states with signed daysUntil', () => {
    const nodes = [
      bareNode('a', '2026-02-08'),
      bareNode('b', '2026-02-10'),
      bareNode('c', '2026-02-12'),
    ]
    const annotated = annotateExamStates(nodes, today)
    expect(annotated.map((n) => n.state)).toEqual(['passed', 'today', 'upcoming'])
    expect(annotated.map((n) => n.daysUntil)).toEqual([-2, 0, 2])
  })

  it('marks exactly one node as next: the first non-passed node', () => {
    const nodes = [
      bareNode('a', '2026-02-08'),
      bareNode('b', '2026-02-10'),
      bareNode('c', '2026-02-12'),
    ]
    const annotated = annotateExamStates(nodes, today)
    expect(annotated.map((n) => n.isNext)).toEqual([false, true, false])
    expect(annotated.filter((n) => n.isNext)).toHaveLength(1)
  })

  it('picks the first upcoming node as next when nothing is today', () => {
    const nodes = [bareNode('a', '2026-02-01'), bareNode('b', '2026-02-15')]
    const annotated = annotateExamStates(nodes, today)
    expect(annotated.map((n) => n.isNext)).toEqual([false, true])
  })

  it('marks no node as next when all exams have passed', () => {
    const nodes = [bareNode('a', '2026-02-01'), bareNode('b', '2026-02-05')]
    const annotated = annotateExamStates(nodes, today)
    expect(annotated.every((n) => n.state === 'passed')).toBe(true)
    expect(annotated.some((n) => n.isNext)).toBe(false)
  })

  it('treats an unparseable date as upcoming with NaN daysUntil (legacy behavior)', () => {
    const annotated = annotateExamStates([bareNode('a', '')], today)
    expect(annotated[0]?.state).toBe('upcoming')
    expect(Number.isNaN(annotated[0]?.daysUntil)).toBe(true)
    expect(annotated[0]?.isNext).toBe(true)
  })

  it('does not mutate the input nodes', () => {
    const node = bareNode('a', '2026-02-12')
    annotateExamStates([node], today)
    expect(node).toEqual(bareNode('a', '2026-02-12'))
  })
})

// ---------------------------------------------------------------------------
// validateCustomExam
// ---------------------------------------------------------------------------

describe('validateCustomExam', () => {
  it('accepts a valid exam, with an optional empty label', () => {
    expect(validateCustomExam({ name: 'Final', label: '', date: '2026-02-10' })).toEqual({
      valid: true,
      errors: {},
    })
    expect(validateCustomExam({ name: 'Final', label: 'Retake', date: '2026-02-10' })).toEqual({
      valid: true,
      errors: {},
    })
  })

  it('requires a non-blank name', () => {
    expect(validateCustomExam({ name: '', label: '', date: '2026-02-10' })).toMatchObject({
      valid: false,
    })
    const blank = validateCustomExam({ name: '   ', label: '', date: '2026-02-10' })
    expect(blank.valid).toBe(false)
    expect(blank.errors.name).toBeDefined()
    expect(blank.errors.label).toBeUndefined()
    expect(blank.errors.date).toBeUndefined()
  })

  it('rejects names longer than 100 characters but accepts exactly 100', () => {
    expect(validateCustomExam({ name: 'a'.repeat(100), label: '', date: '2026-02-10' }).valid).toBe(
      true,
    )
    const result = validateCustomExam({ name: 'a'.repeat(101), label: '', date: '2026-02-10' })
    expect(result.valid).toBe(false)
    expect(result.errors.name).toBeDefined()
  })

  it('rejects labels longer than 30 characters but accepts exactly 30', () => {
    expect(
      validateCustomExam({ name: 'Final', label: 'b'.repeat(30), date: '2026-02-10' }).valid,
    ).toBe(true)
    const result = validateCustomExam({ name: 'Final', label: 'b'.repeat(31), date: '2026-02-10' })
    expect(result.valid).toBe(false)
    expect(result.errors.label).toBeDefined()
  })

  it('requires a valid calendar date', () => {
    for (const date of ['', '10-02-2026', '2026-2-1', '2026-02-30', 'nonsense']) {
      const result = validateCustomExam({ name: 'Final', label: '', date })
      expect(result.valid).toBe(false)
      expect(result.errors.date).toBeDefined()
    }
  })

  it('reports all field errors at once', () => {
    const result = validateCustomExam({ name: '', label: 'b'.repeat(31), date: 'bad' })
    expect(result.valid).toBe(false)
    expect(result.errors.name).toBeDefined()
    expect(result.errors.label).toBeDefined()
    expect(result.errors.date).toBeDefined()
  })

  it('trims name and date before validating', () => {
    expect(validateCustomExam({ name: '  Final  ', label: '', date: ' 2026-02-10 ' }).valid).toBe(
      true,
    )
  })
})

// ---------------------------------------------------------------------------
// hideExam / restoreExam
// ---------------------------------------------------------------------------

describe('hideExam / restoreExam', () => {
  it('appends a new id without mutating the input', () => {
    const input = ['a']
    const result = hideExam(input, 'b')
    expect(result).toEqual(['a', 'b'])
    expect(input).toEqual(['a'])
  })

  it('does not duplicate an already-hidden id', () => {
    const input = ['a']
    const result = hideExam(input, 'a')
    expect(result).toEqual(['a'])
    expect(result).not.toBe(input)
  })

  it('ignores an empty node id', () => {
    expect(hideExam(['a'], '')).toEqual(['a'])
  })

  it('removes an id on restore without mutating the input', () => {
    const input = ['a', 'b', 'c']
    expect(restoreExam(input, 'b')).toEqual(['a', 'c'])
    expect(input).toEqual(['a', 'b', 'c'])
  })

  it('is a no-op when restoring an id that is not hidden', () => {
    expect(restoreExam(['a'], 'x')).toEqual(['a'])
    expect(restoreExam([], 'x')).toEqual([])
  })
})

describe('roadmapStops', () => {
  const at = (id: string, date: string, start = '', end = '') =>
    ({ id, date, start, end, daysUntil: 1 }) as AnnotatedExamNode
  const road = (dates: string[], columns: number) =>
    roadmapStops(
      dates.map((date) => at(date, date)),
      columns,
    ).map(({ row, column, next }) => [row, column, next?.direction ?? null, next?.days ?? null])

  it('winds: one row forward, the next one back', () => {
    const dates = ['2027-02-01', '2027-02-03', '2027-02-10', '2027-02-11', '2027-03-01']
    expect(road(dates, 2)).toEqual([
      [1, 1, 'forward', 2],
      [1, 2, 'down', 7],
      [2, 2, 'back', 1],
      [2, 1, 'down', 18],
      [3, 1, null, null],
    ])
  })

  it('runs straight down in one column', () => {
    expect(road(['2027-02-01', '2027-02-03'], 1)).toEqual([
      [1, 1, 'down', 2],
      [2, 1, null, null],
    ])
    expect(road([], 1)).toEqual([])
  })

  it('makes one stop of exams on the same day, and sees when their hours overlap', () => {
    const day = '2027-02-01'
    const stops = (...exams: AnnotatedExamNode[]) => roadmapStops(exams, 3)
    expect(stops(at('a', day), at('b', day))).toMatchObject([
      { clash: false, next: null, exams: [{ id: 'a' }, { id: 'b' }] },
    ])
    expect(stops(at('a', day, '09:00', '12:00'), at('b', day, '11:00', '14:00'))[0]!.clash).toBe(
      true,
    )
    expect(stops(at('a', day, '09:00', '12:00'), at('b', day, '12:00', '14:00'))[0]!.clash).toBe(
      false,
    )
  })
})

describe('isExamSeason', () => {
  const semester = semesterSchema.parse({
    id: 's',
    name: 'S',
    courses: [makeCourse('c1', 'Calculus', '2027-02-07', '2027-03-07')],
  })
  it.each([
    ['2027-01-23', false],
    ['2027-01-24', true],
    ['2027-03-07', true],
    ['2027-03-08', false],
  ])('on %s: %s', (day, expected) => {
    expect(isExamSeason(semester, new Date(`${day}T10:00`))).toBe(expected)
  })
  it('needs exams', () => {
    expect(isExamSeason({ ...semester, courses: [] }, new Date())).toBe(false)
  })
})
