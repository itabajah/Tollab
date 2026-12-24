import { readNumber } from './readNumber'

it.each([
  ['90', 90],
  [' 87.5 ', 87.5],
  ['0', 0],
  ['', null],
  ['-1', null],
  ['101', null],
  ['ninety', null],
])('reads %j as %j', (text, value) => {
  expect(readNumber(text, 100)).toBe(value)
})
