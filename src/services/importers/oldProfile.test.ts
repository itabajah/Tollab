import oldProfile from '@/services/storage/__fixtures__/profile-before-class-details.json?raw'
import { decodeStoredProfile, encodeStoredProfile } from '@/services/storage/codec'
import catalogRaw from './__fixtures__/catalog-2026-200.json?raw'
import calendar from './__fixtures__/cheesefork-winter-2026.ics?raw'
import { applyImport } from './applyImport'
import { createCatalogSource } from './catalogSource'
import { readCalendar } from './readImport'

/**
 * A profile written by the app as it was before classes had a type and a room.
 * Everyone who used it then has data like this.
 */
const written = JSON.parse(oldProfile).data

describe('a profile saved by the first version', () => {
  const data = decodeStoredProfile(oldProfile)!

  it('loads with everything in it, and stays the same when saved again', () => {
    expect(data).toMatchObject(written)
    expect(decodeStoredProfile(encodeStoredProfile(data, data.lastModified))).toEqual(data)
  })

  it('gains class details from an import and loses nothing', async () => {
    const fetchImpl = async (input: RequestInfo | URL) =>
      String(input).endsWith('courses_2026_200.json')
        ? new Response(catalogRaw)
        : new Response('', { status: 404 })
    const imported = await readCalendar(calendar, '', createCatalogSource({ fetchImpl }))
    const { data: next, report } = applyImport(data, imported)

    const [semester] = next.semesters
    expect(next.semesters).toHaveLength(1)
    const [algorithms, group] = semester!.courses
    const { schedule, exams, number, faculty, ...kept } = written.semesters[0].courses[0]
    expect(algorithms).toMatchObject(kept)
    expect(group).toEqual(data.semesters[0]!.courses[1])

    expect(algorithms).toMatchObject({ number: '02340247', exams: { moedA: '2027-02-07' } })
    expect(algorithms!.schedule).toMatchObject([
      { ...schedule[0], type: 'lecture', number: '10' },
      { ...schedule[1], type: 'tutorial', number: '11' },
      // Not in the calendar, so it may be the user's own.
      { ...schedule[2], source: 'manual' },
    ])
    expect(report.courses.find((c) => c.name === 'אלגוריתמים 1')?.questions).toMatchObject([
      { kind: 'removeClass', answer: false },
      { kind: 'moveExam', from: exams.moedA },
    ])
    expect([number, faculty]).toEqual(['', ''])
  })
})
