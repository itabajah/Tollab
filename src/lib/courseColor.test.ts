import { courseColors, oklchHue } from './courseColor'

describe('oklchHue', () => {
  it.each([
    ['#ff0000', 29],
    ['#0f0', 142],
    ['rgb(0, 0, 255)', 264],
    ['hsl(0, 100%, 50%)', 29],
    ['hsl(360, 100%, 50%)', 29],
  ])('%s', (color, hue) => {
    expect(oklchHue(color)).toBe(hue)
  })

  it('has no hue for grey, an unknown notation or nothing', () => {
    expect(oklchHue('hsl(0, 0%, 50%)')).toBeNull()
    expect(oklchHue('var(--accent)')).toBeNull()
    expect(oklchHue('')).toBeNull()
  })
})

describe('courseColors', () => {
  it('turns the color off for grey', () => {
    expect(courseColors('hsl(0, 0%, 50%)').style).toEqual({ '--course-h': 0, '--course-c': 0 })
    expect(courseColors('#f00').style).toEqual({ '--course-h': 29, '--course-c': 1 })
  })
})
