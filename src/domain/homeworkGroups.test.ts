import { groupProgress, guessGroup, removeGroup, saveGroup } from './homeworkGroups'
import { courseSchema, homeworkGroupSchema } from './model'

const NOW = new Date('2026-12-23T12:00')

const group = (fields: object = {}) =>
  homeworkGroupSchema.parse({ id: 'g', name: 'Webwork', ...fields })

const course = (homework: object[], groups = [group()]) =>
  courseSchema.parse({
    id: 'c',
    name: 'Calculus',
    color: '',
    homeworkGroups: groups,
    homework: homework.map((hw, i) => ({
      id: `h${i}`,
      title: `Webwork ${i + 1}`,
      dueDate: '',
      groupId: 'g',
      ...hw,
    })),
  })

const progress = (rules: object, homework: object[]) =>
  groupProgress(course(homework), group(rules), NOW)

describe('groupProgress', () => {
  it('counts what is done, still needed and can be skipped', () => {
    const homework = [
      { completed: true },
      { completed: true },
      { mark: 80 },
      { dueDate: '2026-12-20' }, // missed, which uses up one of the two to spare
      { dueDate: '2026-12-30' },
      { completed: true, groupId: '' },
    ]
    expect(progress({ total: 12, required: 10 }, homework)).toMatchObject({
      done: 3,
      required: 10,
      needed: 7,
      canSkip: 1,
    })
  })

  it('counts homework done before it was tracked here', () => {
    expect(
      progress({ total: 6, required: 5, doneElsewhere: 5 }, [{ completed: true }]),
    ).toMatchObject({ done: 6, needed: 0 })
  })

  it('needs all of them when only the total is known, and nothing is guessed without it', () => {
    expect(progress({ total: 6 }, [])).toMatchObject({ required: 6, needed: 6, canSkip: 0 })
    expect(progress({}, [{ completed: true }])).toMatchObject({
      done: 1,
      required: null,
      needed: null,
      canSkip: null,
    })
  })

  it('takes the best marks, and gives the missing ones nothing', () => {
    const marks = [{ mark: 60 }, { mark: 100 }, { mark: 90 }]
    const best = progress({ total: 3, required: 2, weight: 10 }, marks)
    expect(best).toMatchObject({ mark: 95, marks: 2, points: 9.5 })
    const early = progress({ total: 12, required: 10, weight: 5 }, marks)
    expect(early.points).toBeCloseTo(1.25)
    expect(early.mark).toBeCloseTo(250 / 3)
  })

  it('stops at 100 with bonus points', () => {
    expect(progress({ required: 1, weight: 5 }, [{ mark: 110 }])).toMatchObject({
      mark: 100,
      points: 5,
    })
  })

  it('counts a mark of 0 as not handed in', () => {
    expect(progress({ required: 1, weight: 5 }, [{ mark: 0 }])).toMatchObject({
      done: 0,
      mark: 0,
      points: 0,
    })
  })

  it('has no points without a weight or marks', () => {
    expect(progress({ required: 1 }, [{ mark: 90 }]).points).toBeNull()
    expect(progress({ required: 1, weight: 5 }, [{ completed: true }]).points).toBeNull()
  })
})

describe('guessGroup', () => {
  const groups = [group(), group({ id: 'w', name: 'Written' })]

  it('finds the group named in the title', () => {
    expect(guessGroup(course([], groups), 'WebWork #7')).toBe('g')
    expect(guessGroup(course([], groups), 'written 3')).toBe('w')
  })

  it('finds the group with homework of the same kind', () => {
    const c = course([{ title: 'גיליון 1', groupId: 'w' }], groups)
    expect(guessGroup(c, 'גיליון 2')).toBe('w')
  })

  it('leaves the rest to the user', () => {
    expect(guessGroup(course([], groups), 'Project')).toBe('')
    expect(guessGroup(course([], groups), '7')).toBe('')
    expect(guessGroup(course([], groups), 'Written webwork')).toBe('')
    expect(guessGroup(course([], [group({ name: '' })]), 'Sheet 1')).toBe('')
  })
})

describe('saveGroup and removeGroup', () => {
  it('moves homework in and out', () => {
    const c = course([{}, {}, { groupId: '' }])
    saveGroup(c, group({ name: 'Sheets' }), new Set(['h0', 'h2']))
    expect(c.homeworkGroups).toMatchObject([{ id: 'g', name: 'Sheets' }])
    expect(c.homework.map((hw) => hw.groupId)).toEqual(['g', '', 'g'])
    saveGroup(c, group({ id: 'w' }), new Set(['h1']))
    expect(c.homeworkGroups).toHaveLength(2)
    removeGroup(c, 'g')
    expect(c.homeworkGroups).toMatchObject([{ id: 'w' }])
    expect(c.homework.map((hw) => hw.groupId)).toEqual(['', 'w', ''])
  })
})
