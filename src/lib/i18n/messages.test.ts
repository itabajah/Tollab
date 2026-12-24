import { ar } from './ar'
import { en } from './en'
import { he } from './he'
import { LANGUAGES, languageFor } from './languages'

/** Every text by its path, where one that takes values is called with a few of them. */
function texts(messages: object, path = ''): Map<string, string> {
  const found = new Map<string, string>()
  for (const [key, value] of Object.entries(messages) as Array<[string, unknown]>) {
    const at = path ? `${path}.${key}` : key
    if (typeof value === 'string') found.set(at, value)
    else if (typeof value === 'function') {
      for (const [n, text] of samples(at, value as (...args: unknown[]) => string)) {
        found.set(`${at}(${n})`, text)
      }
    } else if (value && typeof value === 'object') {
      for (const [inner, text] of texts(value, at)) found.set(inner, text)
    }
  }
  return found
}

const DATE = new Date(2027, 1, 7)
/** One amount for each form that Hebrew or Arabic has. */
const AMOUNTS = [0, 1, 2, 5, 11, 100]

function samples(path: string, text: (...args: unknown[]) => string): Array<[string, string]> {
  if (/^dates\.(short|shortInMonth|day|long)$/.test(path)) return [['date', text(DATE)]]
  if (/^dates\.weekday/.test(path)) return [0, 6].map((day) => [`${day}`, text(day, '10:30')])
  if (path === 'semesterName') return [['Winter', text('Winter', '2026-2027')]]
  if (path === 'exam.inDays') return AMOUNTS.map((n) => [`${n}`, text('midterm', n)])
  if (/\.(midterm|exam|move\w+|removeExam|moed\w*)$|moed/i.test(path) && path !== 'semester.exam') {
    return [['A', text('A', '7.2', '8.2')]]
  }
  return AMOUNTS.map((n) => [`${n}`, text(n, n, n)])
}

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

/** Names that are written the same in every language. */
const NAMES =
  /Cheesefork|Tollab|Kotama|Moodle|YouTube|Panopto|Google|Technion|calendar\.google\.com|\.ics|list=|Ctrl\+V|\{\w+\}/g

const english = texts(en)

describe.each([
  ['Hebrew', he, /[א-ת]/],
  ['Arabic', ar, /[ء-ي]/],
] as const)('the %s texts', (_, messages, script) => {
  const { quips, ...rest } = messages
  const { quips: englishQuips, ...englishRest } = en
  const translated = texts(rest)

  it('has the same texts as English', () => {
    expect([...translated.keys()]).toEqual([...texts(englishRest).keys()])
  })

  it('fills in the same parts', () => {
    for (const [path, text] of translated) {
      expect(placeholders(text), path).toEqual(placeholders(english.get(path)!))
    }
  })

  it('is written in its own letters', () => {
    for (const [path, text] of translated) {
      const words = text.replace(NAMES, '')
      expect(words, path).not.toMatch(/[A-Za-z]{2}/)
      // What is only a name or a number in English is one here too, and a short
      // date is written as "7.2".
      if (
        !path.startsWith('dates.short') &&
        /[A-Za-z]{2}/.test(english.get(path)!.replace(NAMES, ''))
      ) {
        expect(text, path).toMatch(script)
      }
    }
  })

  it('never shows a missing value', () => {
    for (const [path, text] of translated) expect(text, path).not.toMatch(/undefined|NaN|#|^\s*$/)
  })

  it('has lines for every moment, and one that always applies', () => {
    expect(Object.keys(quips)).toEqual(Object.keys(englishQuips))
    for (const [kind, lines] of Object.entries(quips)) {
      expect(
        lines.some((line) => typeof line === 'string'),
        kind,
      ).toBe(true)
      for (const line of lines) {
        const text = typeof line === 'string' ? line : line.text
        expect(text).toMatch(script)
        for (const part of placeholders(text))
          expect(['{time}', '{start}', '{free}']).toContain(part)
      }
    }
  })
})

describe('amounts', () => {
  it('has a form for two in Hebrew', () => {
    expect([1, 2, 3].map(he.dates.days)).toEqual(['יום אחד', 'יומיים', '3 ימים'])
  })

  it('has forms for two, a few and many in Arabic', () => {
    expect([1, 2, 3, 11, 100].map(ar.dates.days)).toEqual([
      'يوم واحد',
      'يومين',
      '3 أيام',
      '11 يومًا',
      '100 يوم',
    ])
  })
})

describe('dates', () => {
  it('writes them the way each language does', () => {
    expect(en.dates.day(DATE)).toBe('Sun 7 Feb')
    expect(he.dates.day(DATE)).toBe('יום א׳ 7.2')
    expect(he.dates.long(DATE)).toBe('יום ראשון, 7 בפברואר')
    expect(he.dates.day(new Date(2027, 1, 6))).toBe('שבת 6.2')
    expect(ar.dates.day(DATE)).toBe('الأحد 7.2')
    expect(ar.dates.long(DATE)).toBe('الأحد، 7 شباط')
  })
})

describe('languageFor', () => {
  it.each([
    [['he-IL', 'en-US'], 'he'],
    [['iw'], 'he'],
    [['ar'], 'ar'],
    [['ru', 'ar-IL', 'en'], 'ar'],
    [['fr'], 'en'],
    [[], 'en'],
  ])('reads %j as %s', (preferred, language) => {
    expect(languageFor(preferred)).toBe(language)
  })

  it('names each language in itself', () => {
    expect(LANGUAGES.map(({ name }) => name)).toEqual(['English', 'עברית', 'العربية'])
  })
})
