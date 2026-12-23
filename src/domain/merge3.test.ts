import { mergeAppData, sameContent } from './merge3'
import { appDataSchema, type AppData } from './model'

const NOW = new Date('2026-07-10T12:00:00.000Z')
const T0 = '2026-07-01T00:00:00.000Z'
const T1 = '2026-07-02T00:00:00.000Z'
const T2 = '2026-07-03T00:00:00.000Z'

const base = (): AppData =>
  appDataSchema.parse({
    lastModified: T0,
    semesters: [
      {
        id: 's1',
        name: 'Spring 2026',
        courses: [
          {
            id: 'c1',
            name: 'Algo',
            color: 'x',
            homework: [
              { id: 'h1', title: 'Wet 1' },
              { id: 'h2', title: 'Wet 2' },
            ],
          },
          { id: 'c2', name: 'Calculus', color: 'x' },
        ],
      },
    ],
  })

const edit = (at: string, recipe: (d: AppData) => void, from = base()): AppData => {
  recipe(from)
  from.lastModified = at
  return from
}
const homework = (d: AppData) => d.semesters[0]!.courses[0]!.homework
const ids = (d: AppData) => d.semesters[0]!.courses.map((c) => c.id)

describe('mergeAppData', () => {
  it('keeps edits made to different things on both sides', () => {
    const local = edit(T1, (d) => {
      homework(d)[0]!.completed = true
      d.settings.theme = 'dark'
    })
    const remote = edit(T2, (d) => {
      homework(d)[0]!.title = 'Wet 1 (new)'
      homework(d).push({ ...homework(d)[1]!, id: 'h3', title: 'Wet 3' })
    })
    const merged = mergeAppData(base(), local, remote, NOW)
    expect(homework(merged).map((h) => [h.title, h.completed])).toEqual([
      ['Wet 1 (new)', true],
      ['Wet 2', false],
      ['Wet 3', false],
    ])
    expect(merged.settings.theme).toBe('dark')
    expect(merged.lastModified).toBe(NOW.toISOString())
  })

  it('carries a deletion over, but an edit beats it', () => {
    const local = edit(T1, (d) => {
      d.semesters[0]!.courses = d.semesters[0]!.courses.slice(0, 1)
    })
    expect(ids(mergeAppData(base(), local, base(), NOW))).toEqual(['c1'])
    expect(ids(mergeAppData(base(), base(), local, NOW))).toEqual(['c1'])
    const edited = edit(T2, (d) => {
      d.semesters[0]!.courses[1]!.notes = 'still taking it'
    })
    expect(ids(mergeAppData(base(), local, edited, NOW))).toContain('c2')
  })

  it('does not infer remote deletions when told not to, but keeps local ones', () => {
    const emptied = edit(T2, (d) => {
      d.semesters = []
    })
    const keep = { remoteDeletes: false }
    expect(mergeAppData(base(), base(), emptied, NOW, keep).semesters).toHaveLength(1)
    expect(mergeAppData(base(), emptied, base(), NOW, keep).semesters).toHaveLength(0)
  })

  it('is a union without a base', () => {
    const local = edit(T1, (d) => {
      d.semesters[0]!.courses.splice(1, 1)
    })
    const remote = edit(T2, (d) => {
      d.semesters[0]!.courses.splice(0, 1)
    })
    expect(ids(mergeAppData(null, local, remote, NOW)).sort()).toEqual(['c1', 'c2'])
  })

  it('lets the later save win when both changed the same field', () => {
    const rename = (at: string, name: string) =>
      edit(at, (d) => {
        d.semesters[0]!.name = name
      })
    const name = (d: AppData) => d.semesters[0]!.name
    expect(name(mergeAppData(base(), rename(T1, 'L'), rename(T2, 'R'), NOW))).toBe('R')
    expect(name(mergeAppData(base(), rename(T2, 'L'), rename(T1, 'R'), NOW))).toBe('L')
    // A clock set years ahead doesn't win for ever: it counts as "now".
    const fresh = rename(NOW.toISOString(), 'L')
    expect(name(mergeAppData(base(), fresh, rename('2099-01-01T00:00:00.000Z', 'R'), NOW))).toBe(
      'L',
    )
  })

  it('keeps a reorder from either side together with new items', () => {
    const reordered = edit(T1, (d) => {
      d.semesters[0]!.courses.reverse()
    })
    const added = edit(T2, (d) => {
      d.semesters[0]!.courses.push({ ...d.semesters[0]!.courses[0]!, id: 'c3' })
    })
    expect(ids(mergeAppData(base(), reordered, added, NOW))).toEqual(['c2', 'c3', 'c1'])
    expect(ids(mergeAppData(base(), added, reordered, NOW))).toEqual(['c2', 'c3', 'c1'])
  })

  it('merges plain id lists such as hidden exams', () => {
    const hide = (at: string, id: string) =>
      edit(at, (d) => {
        d.semesters[0]!.hiddenExamIds.push(id)
      })
    const merged = mergeAppData(base(), hide(T1, 'a'), hide(T2, 'b'), NOW)
    expect(merged.semesters[0]!.hiddenExamIds.sort()).toEqual(['a', 'b'])
  })

  it('returns an input unchanged when it already is the result', () => {
    const local = edit(T1, (d) => {
      d.settings.theme = 'dark'
    })
    expect(mergeAppData(base(), local, base(), NOW)).toBe(local)
    expect(mergeAppData(base(), base(), local, NOW)).toBe(local)
    expect(
      sameContent(
        base(),
        edit(T2, () => {}),
      ),
    ).toBe(true)
  })

  it('never merges lists with repeated ids item by item', () => {
    const dup = edit(T2, (d) => {
      homework(d)[1]!.id = 'h1'
    })
    expect(homework(mergeAppData(null, base(), dup, NOW))).toHaveLength(2)
  })
})
