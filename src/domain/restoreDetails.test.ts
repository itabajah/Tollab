import { appDataSchema } from './model'
import { restoreDetails } from './restoreDetails'

const data = (course: object, semester: object = {}, more: object = {}) =>
  appDataSchema.parse({
    semesters: [
      {
        id: 's',
        name: 'Winter 2026-2027',
        courses: [{ id: 'c', name: 'A', color: '', ...course }],
        ...semester,
      },
    ],
    lastModified: '',
    ...more,
  })

const midterms = [{ id: 'A', moed: 'A', date: '2027-01-01' }]
const known = data(
  {
    gradeType: 'passFail',
    midterms,
    homework: [{ id: 'h', title: 'x', dueDate: '2027-01-01', dueTime: '12:00' }],
  },
  { startDate: '2026-10-28', studyPlan: { hours: { 'c:A': 10 } } },
  { gradeGoal: { target: 85 } },
)

describe('restoreDetails', () => {
  it('puts back the planning fields a version 4 app dropped, and keeps its own edits', () => {
    const old = data(
      { name: 'Renamed', homework: [{ id: 'h', title: 'x', dueDate: '2027-01-01', dueTime: '' }] },
      { startDate: '2026-11-01' },
    )
    const restored = restoreDetails(old, known, 4)
    expect(restored.gradeGoal.target).toBe(85)
    expect(restored.semesters[0]?.studyPlan.hours).toEqual({ 'c:A': 10 })
    expect(restored.semesters[0]?.courses[0]).toMatchObject({
      name: 'Renamed',
      gradeType: 'passFail',
      midterms,
    })
    // Version 4 knows these, so what it saved is what the user did.
    expect(restored.semesters[0]?.startDate).toBe('2026-11-01')
    expect(restored.semesters[0]?.courses[0]?.homework[0]?.dueTime).toBe('')
  })

  it('also puts back the class details for an older app', () => {
    const restored = restoreDetails(data({}), known, 3)
    expect(restored.semesters[0]?.startDate).toBe('2026-10-28')
    expect(restored.semesters[0]?.courses[0]?.midterms).toHaveLength(1)
  })

  it('puts back what Moodle said for a version 5 app, and only that', () => {
    const moodleItems = [{ id: '7@moodle', due: '2027-01-01 23:59', homeworkId: '' }]
    const before = data({ gradeType: 'passFail' }, { moodleItems })
    const restored = restoreDetails(data({}), before, 5)
    expect(restored.semesters[0]?.moodleItems).toEqual(moodleItems)
    expect(restored.semesters[0]?.courses[0]?.gradeType).toBe('numeric')
  })

  it('puts back homework groups and marks for a version 6 app, and only those', () => {
    const homeworkGroups = [{ id: 'g', name: 'Webwork', total: 12, required: 10 }]
    const before = data({
      gradeType: 'passFail',
      homeworkGroups,
      homeworkMinExam: 55,
      homework: [{ id: 'h', title: 'x', dueDate: '', groupId: 'g', mark: 90 }],
    })
    const old = data({
      homework: [
        { id: 'h', title: 'y', dueDate: '' },
        { id: 'new', title: 'z', dueDate: '' },
      ],
    })
    const [course] = restoreDetails(old, before, 6).semesters[0]!.courses
    expect(course).toMatchObject({ homeworkGroups, homeworkMinExam: 55, gradeType: 'numeric' })
    expect(course!.homework).toMatchObject([
      { title: 'y', groupId: 'g', mark: 90 },
      { title: 'z', groupId: '', mark: null },
    ])
  })

  it('changes nothing written by this version', () => {
    const current = data({})
    expect(restoreDetails(current, known, 7)).toBe(current)
  })

  it('keeps following the device, unless a theme was picked in the older app', () => {
    const device = data({}, {}, { settings: { themeFromDevice: true } })
    expect(restoreDetails(data({}), device, 5).settings.themeFromDevice).toBe(true)
    const dark = data({}, {}, { settings: { theme: 'dark' } })
    expect(restoreDetails(dark, device, 5).settings).toMatchObject({
      theme: 'dark',
      themeFromDevice: false,
    })
  })
})
