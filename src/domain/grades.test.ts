import { gradeSummary, neededForTarget, type GradedCourse } from '@/domain/grades'

const course = (over: Partial<GradedCourse> = {}): GradedCourse => ({
  number: '',
  points: '3',
  grade: '',
  gradeType: 'numeric',
  ...over,
})

describe('gradeSummary', () => {
  it('has no average before any grade is entered', () => {
    expect(gradeSummary([course()]).average).toBeNull()
  })

  it('weights each grade by credit points', () => {
    const result = gradeSummary([
      course({ points: '5', grade: '90' }),
      course({ points: '2.5', grade: '60' }),
    ])
    expect(result.average).toBeCloseTo(80)
    expect(result.countedPoints).toBe(7.5)
  })

  it('counts a failed course in the average but not in earned points', () => {
    const result = gradeSummary([
      course({ points: '3', grade: '54' }),
      course({ points: '3', grade: '55' }),
    ])
    expect(result.average).toBeCloseTo(54.5)
    expect(result.earnedPoints).toBe(3)
  })

  it('uses the last grade of a repeated course even when it is lower', () => {
    const result = gradeSummary([
      course({ number: '01040031', grade: '80' }),
      course({ number: '104031', grade: '70' }),
      course({ number: '1040031', grade: '70' }),
    ])
    // The six-digit 104031 and the eight-digit 01040031 are the same course.
    expect(result.average).toBe(70)
    expect(result.countedPoints).toBe(3)
  })

  it('keeps the earlier grade while a repeat has no grade yet', () => {
    const result = gradeSummary([
      course({ number: '01040031', grade: '60' }),
      course({ number: '01040031' }),
    ])
    expect(result.average).toBe(60)
  })

  it('never merges courses that have no number', () => {
    expect(gradeSummary([course({ grade: '60' }), course({ grade: '80' })]).average).toBe(70)
  })

  it('leaves pass/fail and excluded courses out of the average', () => {
    const result = gradeSummary([
      course({ grade: '80' }),
      course({ grade: '100', gradeType: 'passFail' }),
      course({ grade: '100', gradeType: 'excluded' }),
    ])
    expect(result.average).toBe(80)
  })

  it('ignores grades and points that are not valid numbers', () => {
    const result = gradeSummary([
      course({ grade: '80' }),
      course({ grade: 'abc' }),
      course({ grade: '101' }),
      course({ grade: '100', points: '' }),
      course({ grade: '100', points: '-3' }),
    ])
    expect(result.average).toBe(80)
  })

  it('includes grades earned before the stored semesters', () => {
    const result = gradeSummary([course({ points: '10', grade: '90' })], {
      points: 30,
      average: 70,
    })
    expect(result.average).toBe(75)
    expect(result.earnedPoints).toBe(40)
  })
})

describe('neededForTarget', () => {
  it('gives the average needed over the ungraded courses', () => {
    const result = neededForTarget(
      [course({ points: '6', grade: '80' }), course({ points: '3' }), course({ points: '3' })],
      85,
    )
    expect(result).toEqual({ status: 'possible', needed: 90, openPoints: 6 })
  })

  it('rounds up so the stated grade really reaches the target', () => {
    const result = neededForTarget(
      [course({ points: '3', grade: '80' }), course({ points: '4' })],
      85,
    )
    // Exactly 88.75.
    expect(result).toMatchObject({ needed: 88.8 })
  })

  it('does not round an exact answer up because of floating point noise', () => {
    const result = neededForTarget([course({ grade: '84.9' }), course()], 85)
    expect(result).toMatchObject({ needed: 85.1 })
  })

  it('reports a target above what 100 in everything would give', () => {
    const result = neededForTarget([course({ points: '9', grade: '60' }), course()], 85)
    expect(result.status).toBe('impossible')
  })

  it('reports a target that is safe whatever happens', () => {
    const result = neededForTarget([course({ points: '30', grade: '95' }), course()], 60)
    expect(result.status).toBe('reached')
  })

  it('compares the current average when no ungraded course is left', () => {
    expect(neededForTarget([course({ grade: '90' })], 85).status).toBe('reached')
    expect(neededForTarget([course({ grade: '80' })], 85).status).toBe('impossible')
  })

  it('has nothing to say without grades or ungraded courses', () => {
    expect(neededForTarget([], 85).status).toBe('empty')
  })

  it('drops the old grade of a course that is being repeated', () => {
    const result = neededForTarget(
      [
        course({ number: '01040031', grade: '50' }),
        course({ grade: '90' }),
        course({ number: '01040031' }),
      ],
      85,
    )
    expect(result).toMatchObject({ status: 'possible', needed: 80 })
  })
})
