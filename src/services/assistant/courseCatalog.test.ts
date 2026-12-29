import { createEmptyAppData, semesterSchema } from '@/domain/model'
import raw from '../importers/__fixtures__/catalog-2026-200.json'
import { parseCatalog, type Catalog } from '../importers/catalog'
import type { CatalogSource } from '../importers/catalogSource'
import { createCourseCatalog } from './courseCatalog'

const courses = parseCatalog(raw)
const ALGORITHMS = '02340247'
const SYSTEMS = '02340123'
const NONE: Catalog = new Map()

const semester = semesterSchema.parse({
  id: 's',
  name: 'Winter 2026-2027',
  courses: [{ id: 'algo', name: 'אלגוריתמים 1', number: ALGORITHMS, color: '#123456' }],
})
const data = { ...createEmptyAppData(''), semesters: [semester] }

function setup(source: Partial<CatalogSource> = {}) {
  const openSource = vi.fn((): CatalogSource => ({
    term: async () => courses,
    recent: async () => NONE,
    semesterDates: async () => ({
      startDate: '2026-10-28',
      endDate: '2027-01-28',
      daysOff: ['2026-12-09'],
    }),
    ...source,
  }))
  return { openSource, catalog: createCourseCatalog(openSource) }
}

interface Found {
  asked: string
  found: Record<string, unknown>[]
  not_taught_this_semester?: true
}
const lookedUp = (facts: Record<string, unknown>) => facts.looked_up as Found[]

describe('looking up a course', () => {
  it('finds it by number, by name and by its id, with everything the catalog says', async () => {
    const { catalog } = setup()
    for (const wanted of [ALGORITHMS, '234247', 'אלגוריתמים 1', 'algo']) {
      const { facts, numbers } = await catalog.lookup(semester, [wanted])
      expect(numbers, wanted).toEqual([ALGORITHMS])
      expect(lookedUp(facts)[0]!.found).toMatchObject([
        { number: ALGORITHMS, points: '3', prerequisites: '02340218 ו-02340141' },
      ])
    }
  })

  it('joins the three lists of courses without extra credit', async () => {
    const { facts } = await setup().catalog.lookup(semester, [ALGORITHMS])
    const [course] = lookedUp(facts)[0]!.found
    expect(course!.no_extra_credit_with).toEqual(expect.arrayContaining(['00440268', '02140910']))
  })

  it('finds a name that isn’t quite right', async () => {
    const { facts } = await setup().catalog.lookup(semester, ['קורס מערכות ההפעלה'])
    expect(lookedUp(facts)[0]!.found.map(({ number }) => number)).toContain(SYSTEMS)
  })

  it('says so when there is no such course, and when the catalog can’t be read', async () => {
    const { facts, numbers } = await setup().catalog.lookup(semester, ['09999999'])
    expect(lookedUp(facts)).toEqual([{ asked: '09999999', found: [] }])
    expect(numbers).toEqual([])

    const { catalog, openSource } = setup({ term: async () => NONE })
    expect((await catalog.lookup(semester, [ALGORITHMS])).facts).toEqual({ unavailable: true })
    await catalog.lookup(semester, [ALGORITHMS])
    expect(openSource, 'tried again the next time').toHaveBeenCalledTimes(2)
  })

  it('tells what an earlier semester says, but doesn’t let it be added', async () => {
    const without = new Map(courses)
    without.delete(SYSTEMS)
    const { catalog } = setup({ term: async () => without, recent: async () => courses })
    const { facts, numbers } = await catalog.lookup(semester, [SYSTEMS])
    expect(lookedUp(facts)[0]).toMatchObject({
      not_taught_this_semester: true,
      found: [{ number: SYSTEMS }],
    })
    expect(lookedUp(facts)[0]!.found[0]).not.toHaveProperty('moed_a')
    expect(numbers).toEqual([])
  })
})

describe('a course from the catalog', () => {
  it('has the classes of the group, the exams, and the dates of the semester', async () => {
    const { catalog } = setup()
    const { facts } = await catalog.lookup(semester, [SYSTEMS])
    const { group } = (lookedUp(facts)[0]!.found[0]!.groups as { group: string }[])[0]!
    const added = catalog.newCourse(data, semester, { number: SYSTEMS, group })!
    expect(added.course).toMatchObject({ number: SYSTEMS, exams: { moedA: '2027-02-17' } })
    expect(added.course.schedule.length).toBeGreaterThan(0)
    expect(added.course.schedule.every((slot) => slot.group === group)).toBe(true)
    expect(added.dates).toMatchObject({ startDate: '2026-10-28', endDate: '2027-01-28' })
  })

  it('has no classes until the group is known', async () => {
    const { catalog } = setup()
    await catalog.lookup(semester, [SYSTEMS])
    expect(
      catalog.newCourse(data, semester, { number: SYSTEMS, group: '' })!.course.schedule,
    ).toEqual([])
  })

  it('is refused for an unknown group, a wrong number and one that is already there', async () => {
    const { catalog } = setup()
    expect(catalog.newCourse(data, semester, { number: SYSTEMS, group: '' })).toBeNull()
    await catalog.lookup(semester, [SYSTEMS])
    expect(catalog.newCourse(data, semester, { number: SYSTEMS, group: '999' })).toBeNull()
    expect(catalog.newCourse(data, semester, { number: '09999999', group: '' })).toBeNull()
    expect(catalog.newCourse(data, semester, { number: ALGORITHMS, group: '' })).toBeNull()
  })
})
