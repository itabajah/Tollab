import { shortName } from './shortName'

it.each([
  ['מבני נתונים', 'מנ'],
  ['חשבון דיפרנציאלי ואינטגרלי 2מ׳', 'חד'],
  ['מב.לתורת הקבוצות', 'מל'],
  ['Physics 2', 'P2'],
  ['introduction to CS', 'IT'],
  ['Algebra', 'Al'],
  ['—', '?'],
])('shortens %s to %s', (name, short) => {
  expect(shortName(name)).toBe(short)
})
