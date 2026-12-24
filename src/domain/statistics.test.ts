import { semesterSchema } from './model'
import {
  gradePulls,
  homeworkCounts,
  recordingCounts,
  semesterAverages,
  studyHours,
  weeksAhead,
} from './statistics'

const NOW = new Date('2026-12-23T12:00') // a Wednesday

const semester = (courses: object[], fields: object = {}) =>
  semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    courses: courses.map((course, i) => ({
      id: `c${i}`,
      name: `Course ${i}`,
      color: '',
      ...course,
    })),
    ...fields,
  })
const hw = (id: string, dueDate: string, completed = false) => ({
  id,
  title: id,
  dueDate,
  completed,
})

describe('grades', () => {
  it('has the average of each semester with grades, oldest first', () => {
    const graded = (name: string, grade: string) => semester([{ points: '4', grade }], { name })
    const averages = semesterAverages([
      graded('Winter 2026-2027', '90'),
      graded('Spring 2026', ''),
      graded('Winter 2025-2026', '80'),
    ])
    expect(averages.map((a) => [a.semester.name, a.average])).toEqual([
      ['Winter 2025-2026', 80],
      ['Winter 2026-2027', 90],
    ])
  })

  it('says how much each course raises or lowers the average', () => {
    const { courses } = semester([
      { points: '4', grade: '80' },
      { points: '4', grade: '100' },
      { points: '4', grade: '' },
    ])
    const pulls = gradePulls(courses, { points: 0, average: 0 })
    expect(pulls.map((p) => [p.course.id, p.effect])).toEqual([
      ['c1', 10],
      ['c0', -10],
    ])
  })

  it('has nothing to compare one course with, and leaves out what changes nothing', () => {
    const one = semester([{ points: '4', grade: '80' }]).courses
    expect(gradePulls(one, { points: 0, average: 0 })).toEqual([])
    expect(gradePulls(one, { points: 10, average: 80 })).toEqual([])
    expect(gradePulls([], { points: 0, average: 0 })).toEqual([])
  })
})

describe('counts', () => {
  it('puts the course with the most homework left first', () => {
    const { courses } = semester([
      { homework: [hw('a', '2026-12-20', true), hw('b', '2026-12-30')] },
      {},
      { homework: [hw('c', '2026-12-20'), hw('d', '2026-12-30'), hw('e', '')] },
    ])
    expect(homeworkCounts(courses, NOW)).toMatchObject([
      { course: { id: 'c2' }, done: 0, total: 3, late: 1 },
      { course: { id: 'c0' }, done: 1, total: 2, late: 0 },
    ])
  })

  it('counts watched recordings over all groups', () => {
    const item = (id: string, watched = false) => ({ id, watched })
    const { courses } = semester([
      {
        recordings: {
          tabs: [
            { id: 'lectures', name: 'Lectures', items: [item('1', true), item('2')] },
            { id: 'tutorials', name: 'Tutorials', items: [item('3')] },
          ],
        },
      },
    ])
    expect(recordingCounts(courses)).toMatchObject([{ done: 1, total: 3 }])
  })
})

describe('weeksAhead', () => {
  it('counts open homework and exams from this week on, up to the last week with any', () => {
    const weeks = weeksAhead(
      semester(
        [
          {
            homework: [
              hw('late', '2026-12-21'),
              hw('done', '2026-12-24', true),
              hw('today', '2026-12-23'),
              hw('a', '2027-01-04'),
              hw('b', '2027-01-05'),
            ],
            exams: { moedA: '2027-01-12' },
          },
        ],
        { startDate: '2026-10-25', endDate: '2027-01-28' },
      ),
      NOW,
    )
    expect(
      weeks.map(({ homework, exams, isNow, busiest }) => ({ homework, exams, isNow, busiest })),
    ).toEqual([
      { homework: 1, exams: 0, isNow: true, busiest: false },
      { homework: 0, exams: 0, isNow: false, busiest: false },
      { homework: 2, exams: 0, isNow: false, busiest: true },
      { homework: 0, exams: 1, isNow: false, busiest: false },
    ])
  })

  it('is empty when nothing is ahead', () => {
    expect(weeksAhead(semester([{ homework: [hw('a', '2026-12-01')] }]), NOW)).toEqual([])
    expect(weeksAhead(semester([]), NOW)).toEqual([])
  })
})

describe('studyHours', () => {
  it('has planned and studied hours of the exams that have any', () => {
    const session = { id: 'x', examId: 'c0:A', date: '2026-12-20', hours: 3, done: true }
    const hours = studyHours(
      semester([{ exams: { moedA: '2027-02-07', moedB: '2027-03-07' } }], {
        studyPlan: { hours: { 'c0:A': 10 }, sessions: [session] },
      }),
      '2026-12-23',
    )
    expect(hours).toMatchObject([{ exam: { id: 'c0:A' }, done: 3, planned: 10 }])
  })
})
