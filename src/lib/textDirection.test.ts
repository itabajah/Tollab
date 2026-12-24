import { textDirection } from './textDirection'

it.each([
  ['תרגיל 2 is still open and three days late', 'ltr'],
  ['Tollab לא מצא את הקורס', 'rtl'],
  ['تمرين 2 في אלגוריתמים', 'rtl'],
  ['23:59', 'auto'],
] as const)('goes by most of the letters: %s', (text, direction) => {
  expect(textDirection(text)).toBe(direction)
})
