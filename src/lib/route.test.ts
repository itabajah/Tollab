import { courseHref, parseRoute, routeHref, type Route } from './route'

describe('routes', () => {
  it.each<[string, Route]>([
    ['#/', { screen: 'today' }],
    ['#/week', { screen: 'week' }],
    ['#/semester', { screen: 'semester' }],
    ['#/exams', { screen: 'exams' }],
    ['#/courses', { screen: 'courses' }],
    ['#/statistics', { screen: 'statistics' }],
    ['#/import', { screen: 'import' }],
    ['#/course/abc', { screen: 'course', courseId: 'abc' }],
    [
      '#/course/a%2Fb/homework/h%201',
      { screen: 'course', courseId: 'a/b', focus: { kind: 'homework', id: 'h 1' } },
    ],
    [
      '#/course/abc/exam/B',
      { screen: 'course', courseId: 'abc', focus: { kind: 'exam', moed: 'B' } },
    ],
    [
      '#/course/abc/recordings',
      { screen: 'course', courseId: 'abc', focus: { kind: 'recordings' } },
    ],
  ])('%s reads and writes back', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route)
    expect(routeHref(route)).toBe(hash)
  })

  it('opens Today for an empty or unknown address', () => {
    for (const hash of ['', '#', '#/nowhere', '#/course', '#/course/'])
      expect(parseRoute(hash)).toEqual({ screen: 'today' })
  })

  it('opens the course itself when the rest of the address is unknown', () => {
    expect(parseRoute('#/course/abc/exam/C')).toEqual({ screen: 'course', courseId: 'abc' })
    expect(parseRoute('#/course/%E0%A4%A')).toEqual({ screen: 'course', courseId: '%E0%A4%A' })
  })

  it('links to a course', () => {
    expect(courseHref('abc')).toBe('#/course/abc')
  })
})
