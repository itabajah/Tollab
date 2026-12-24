import { appDataSchema, semesterSchema } from '@/domain/model'
import catalogRaw from './__fixtures__/catalog-2026-200.json?raw'
import { catalogGroups, catalogImport, searchCatalog } from './addFromCatalog'
import { applyImport } from './applyImport'
import { parseCatalog, type CatalogEntry } from './catalog'

const catalog = parseCatalog(JSON.parse(catalogRaw))
const blank = [...catalog.values()][0]!
const entry = (number: string, name: string, more: Partial<CatalogEntry> = {}): CatalogEntry => ({
  ...blank,
  number,
  name,
  midterms: [],
  examNotes: { A: '', B: '' },
  classes: [],
  ...more,
})
const small = new Map(
  [
    entry('02340247', 'אלגוריתמים 1'),
    entry('02360343', 'מבוא לאלגוריתמים'),
    entry('01140051', 'פיסיקה 1'),
    entry('01140081', 'מעבדה לפיסיקה 1'),
  ].map((e) => [e.number, e]),
)
const catalogOf = (...entries: CatalogEntry[]) => new Map(entries.map((e) => [e.number, e]))
const names = (query: string) => searchCatalog(small, query).map((e) => e.name)

describe('searchCatalog', () => {
  it('finds nothing for a blank query', () => {
    expect(names('  ')).toEqual([])
  })

  it('finds a course by the start of its new or its old number', () => {
    expect(names('0234')).toEqual(['אלגוריתמים 1'])
    expect(names('234247')).toEqual(['אלגוריתמים 1'])
    expect(names('2342')).toEqual(['אלגוריתמים 1'])
  })

  it('finds by any part of the name, names that start with it first', () => {
    expect(names('פיסיקה 1')).toEqual(['פיסיקה 1', 'מעבדה לפיסיקה 1'])
  })

  it('needs every word, in any order', () => {
    expect(names('פיסיקה מעבדה')).toEqual(['מעבדה לפיסיקה 1'])
    expect(names('פיסיקה כימיה')).toEqual([])
  })

  it('stops at the limit', () => {
    expect(searchCatalog(catalog, 'א', 2).length).toBeLessThanOrEqual(2)
  })
})

const slot = (group: string, number: string, day: number, type: 'lecture' | 'tutorial') => ({
  day,
  start: '10:30',
  end: '12:30',
  type,
  number,
  title: '',
  room: 'טאוב 2',
  lecturer: '',
  group,
})
const twoGroups = entry('02340247', 'אלגוריתמים 1', {
  classes: [
    slot('11', '10', 0, 'lecture'),
    slot('11', '11', 1, 'tutorial'),
    slot('12', '10', 0, 'lecture'),
    slot('12', '12', 2, 'tutorial'),
  ],
})

describe('adding a course from the catalog', () => {
  const semester = semesterSchema.parse({ id: 's', name: 'Winter 2026-2027' })
  const data = appDataSchema.parse({ semesters: [semester], lastModified: '' })
  const add = (to: typeof data, group: string) =>
    applyImport(
      to,
      catalogImport(twoGroups, group, to.semesters[0]!, catalogOf(twoGroups)),
      {},
      's',
    )

  it('lists the registration groups with their classes', () => {
    expect(catalogGroups(twoGroups).map((g) => [g.group, g.classes.length])).toEqual([
      ['11', 2],
      ['12', 2],
    ])
  })

  it('adds the course with its details and the classes of the chosen group', () => {
    const { data: next, report } = add(data, '12')
    expect(report.courses[0]?.status).toBe('new')
    const course = next.semesters[0]!.courses[0]!
    expect(course).toMatchObject({ number: '02340247', name: 'אלגוריתמים 1', points: blank.points })
    expect(course.schedule.map((s) => [s.number, s.group])).toEqual([
      ['10', '12'],
      ['12', '12'],
    ])
  })

  it('switches the classes when another group is chosen later', () => {
    const { data: next } = add(add(data, '12').data, '11')
    expect(next.semesters[0]!.courses).toHaveLength(1)
    expect(next.semesters[0]!.courses[0]!.schedule.map((s) => s.number)).toEqual(['10', '11'])
  })

  describe('when the saved course has another course’s number', () => {
    const namesake = entry('00460267', 'אלגוריתמים 1', { points: '9' })
    const both = catalogOf(namesake, twoGroups)
    const wrong = (schedule: unknown[]) =>
      appDataSchema.parse({
        semesters: [
          {
            ...semester,
            courses: [
              {
                id: 'c',
                name: 'אלגוריתמים 1',
                color: '',
                number: '00460267',
                points: '9',
                schedule,
              },
            ],
          },
        ],
        lastModified: '',
      })
    const pick = (to: typeof data) =>
      applyImport(to, catalogImport(twoGroups, '12', to.semesters[0]!, both), {}, 's').data
        .semesters[0]!.courses

    it('corrects it when the classes show that it is this one', () => {
      const courses = pick(wrong([slot('12', '12', 2, 'tutorial')]))
      expect(courses).toMatchObject([{ id: 'c', number: '02340247', points: blank.points }])
    })

    it('adds a second course when nothing shows that', () => {
      expect(pick(wrong([]))).toHaveLength(2)
    })
  })

  it('leaves the dates of the semester alone', () => {
    expect(add(data, '12').report.datesChanged).toBe(false)
  })
})
