import { canonicalCourseNumber, isSameCourse } from '@/domain/courseIdentity'

const named = (name: string, number = '') => ({ name, number })

describe('canonicalCourseNumber', () => {
  it.each([
    ['234247', '02340247'],
    ['0234-0247', '02340247'],
    ['2340247', '02340247'],
    ['094101', '00940101'],
    ['94101', '00940101'],
    ['', ''],
  ])('writes %s as %s', (value, expected) => {
    expect(canonicalCourseNumber(value)).toBe(expected)
  })
})

describe('isSameCourse', () => {
  it('ignores spacing, letter case and quote style in names', () => {
    expect(isSameCourse(named('מד״ר  ח׳'), named(`מד"ר ח'`))).toBe(true)
    expect(isSameCourse(named('Linear Algebra'), named('linear algebra '))).toBe(true)
  })

  it('goes by the name when only one side has a number', () => {
    expect(isSameCourse(named('234247 - אלגוריתמים 1'), named('אלגוריתמים 1'))).toBe(true)
  })

  it('never treats two nameless courses as the same', () => {
    expect(isSameCourse(named(''), named(''))).toBe(false)
  })
})
