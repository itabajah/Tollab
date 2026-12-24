import { VALIDATION_LIMITS, type Course } from '@/domain/model'
import { daysBetween, formatYmd } from '@/lib/dates'

/**
 * Reads homework typed the way a student would text it — "גיליון 9 חדו"א יום
 * ראשון", "calc sheet 9 sunday", "وظيفة 9 فيزياء يوم الأحد" — into a title, a
 * course and a due date.
 *
 * The result is a suggestion the user sees and can correct before saving, so an
 * unclear course is reported as several candidates instead of being guessed.
 */
export interface QuickAddResult {
  /** What is left once the course and the date are taken out; may be ''. */
  title: string
  /** Courses the text could mean: one = found, several = ask, none = not mentioned. */
  courseIds: string[]
  /** YYYY-MM-DD, or '' when no date was mentioned. */
  dueDate: string
  /** HH:MM, or '' when no time was mentioned; never set without a date. */
  dueTime: string
}

interface Token {
  raw: string
  /** Lowercased, without quotes, geresh and surrounding punctuation. */
  word: string
}

type QuickAddCourse = Pick<Course, 'id' | 'name' | 'number'>

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** Arabic letters that are often typed for each other become one. */
function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064b-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
}

function normalize(text: string): string {
  return normalizeArabic(text.toLowerCase())
    .replace(/["'׳״’”“]/g, '')
    .replace(/^[\s,.;:()[\]،؛–-]+|[\s,.;:()[\]،؛–-]+$/g, '')
    .replace(/פיזיק/g, 'פיסיק')
    .replace(/ליניאר/g, 'לינאר')
}

function tokenize(text: string): Token[] {
  return text
    .split(/\s+/)
    .filter((raw) => raw !== '')
    .map((raw) => ({ raw, word: normalize(raw) }))
}

/** "The", "in the", "to the", "in" and "to", which Arabic writes onto the word. */
const ARABIC_PREFIX = /^(?:بال|لل|ال|ب|ل)(?=[ء-ي]{2})/

/**
 * The word itself, then the word without its prefix: one of the given Hebrew
 * letters ("לראשון") or an Arabic one ("للأحد").
 */
function withoutPrefix(word: string, prefixes: string): string[] {
  if (word.length <= 3) return [word]
  if (prefixes.includes(word.charAt(0))) return [word, word.slice(1)]
  return ARABIC_PREFIX.test(word) ? [word, word.replace(ARABIC_PREFIX, '')] : [word]
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const RELATIVE_DAYS: ReadonlyMap<string, number> = new Map([
  ['היום', 0],
  ['today', 0],
  ['tonight', 0],
  ['מחר', 1],
  ['tomorrow', 1],
  ['מחרתיים', 2],
  ['اليوم', 0],
  ['الليله', 0],
  ['بكرا', 1],
  ['بكره', 1],
  ['غدا', 1],
  ['غد', 1],
])

const WEEKDAYS: ReadonlyMap<string, number> = new Map(
  [
    ['ראשון', 'sunday', 'sun', 'احد'],
    ['שני', 'monday', 'mon', 'اثنين', 'اتنين'],
    ['שלישי', 'tuesday', 'tue', 'ثلاثاء', 'ثلاثا', 'تلاتاء', 'تلاتا'],
    ['רביעי', 'wednesday', 'wed', 'اربعاء', 'اربعا'],
    ['חמישי', 'thursday', 'thu', 'خميس'],
    ['שישי', 'friday', 'fri', 'جمعه'],
    ['שבת', 'saturday', 'sat', 'سبت'],
  ].flatMap((names, day) => names.map((name) => [name, day] as const)),
)

/** Weekday names that also count things: "גיליון ראשון" is the first sheet. */
const ALSO_NUMBERS = new Set('ראשון שני שלישי רביעי חמישי שישי احد اثنين اتنين'.split(' '))

/** "יום א" style weekday letters; only meaningful right after "יום". */
const WEEKDAY_LETTERS = 'אבגדהוש'

const MONTHS: ReadonlyMap<string, number> = new Map(
  [
    ['ינואר', 'january', 'jan', 'كانون الثاني', 'يناير'],
    ['פברואר', 'february', 'feb', 'شباط', 'فبراير'],
    ['מרץ', 'march', 'mar', 'اذار', 'مارس'],
    ['אפריל', 'april', 'apr', 'نيسان', 'ابريل'],
    ['מאי', 'may', 'ايار', 'مايو'],
    ['יוני', 'june', 'jun', 'حزيران', 'يونيو'],
    ['יולי', 'july', 'jul', 'تموز', 'يوليو'],
    ['אוגוסט', 'august', 'aug', 'اب', 'اغسطس'],
    ['ספטמבר', 'september', 'sep', 'ايلول', 'سبتمبر'],
    ['אוקטובר', 'october', 'oct', 'تشرين الاول', 'اكتوبر'],
    ['נובמבר', 'november', 'nov', 'تشرين الثاني', 'نوفمبر'],
    ['דצמבר', 'december', 'dec', 'كانون الاول', 'ديسمبر'],
  ].flatMap((names, month) => names.map((name) => [name, month] as const)),
)

const DAY_WORDS = new Set(['יום', 'ביום', 'ליום', 'يوم', 'بيوم', 'ليوم'])
const DATE_LEADS = new Set([
  ...DAY_WORDS,
  ...'עד להגשה הגשה due by on until حتي لحد لغايه قبل تسليم التسليم'.split(' '),
])

/** How far back a date without a year may lie before it means next year. */
const MAX_DAYS_LATE = 60

function addDays(today: Date, days: number): Date {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + days)
}

/** The next such weekday; naming today's weekday means a week from now. */
function nextWeekday(today: Date, day: number): Date {
  return addDays(today, (day - today.getDay() + 7) % 7 || 7)
}

function calendarDate(today: Date, day: number, month: number, year?: number): Date | null {
  const thisYear = today.getFullYear()
  const years =
    year === undefined ? [thisYear - 1, thisYear, thisYear + 1] : [year < 100 ? 2000 + year : year]
  for (const y of years) {
    const date = new Date(y, month, day)
    if (date.getMonth() !== month || date.getDate() !== day) continue
    if (year !== undefined || daysBetween(today, date) >= -MAX_DAYS_LATE) return date
  }
  return null
}

interface TimeMatch {
  start: number
  end: number
  time: string
}

const TIME_LEADS = new Set(
  'עד בשעה שעה at by until due حتي لحد لغايه قبل الساعه ساعه بالساعه عالساعه'.split(' '),
)
/** "Until midnight" means the end of that day, not its first minute. */
const MIDNIGHT = new Set(['חצות', 'midnight'])
/** Before "الليل", the same in two words. */
const MIDDLE_OF = new Set(['منتصف', 'بمنتصف', 'نص', 'بنص'])

/** A clock time: "23:59", "ב-23:59", "8:30pm", "11pm". */
function clockTime(word: string): string | null {
  for (const name of withoutPrefix(word, 'בל')) if (MIDNIGHT.has(name)) return '23:59'
  const match = /^(?:[בלبل][-־]?)?(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(word)
  if (!match) return null
  const [, hourText, minuteText, half] = match
  // A bare number is part of the title, never a time.
  if (minuteText === undefined && half === undefined) return null
  let hour = Number(hourText)
  const minute = Number(minuteText ?? 0)
  if (half) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (half === 'pm' ? 12 : 0)
  }
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function findTime(tokens: readonly Token[]): TimeMatch | null {
  for (let at = tokens.length - 1; at >= 0; at--) {
    const word = tokens[at]?.word ?? ''
    const inTwoWords = word === 'الليل' && MIDDLE_OF.has(tokens[at - 1]?.word ?? '')
    const time = inTwoWords ? '23:59' : clockTime(word)
    if (time === null) continue
    let start = inTwoWords ? at - 1 : at
    while (start > 0 && TIME_LEADS.has(tokens[start - 1]?.word ?? '')) start--
    return { start, end: at + 1, time }
  }
  return null
}

interface DateMatch {
  start: number
  end: number
  date: Date
}

/** The date expression that starts exactly at `at`, ignoring any lead word. */
function dateAt(tokens: readonly Token[], at: number, today: Date): DateMatch | null {
  const word = tokens[at]?.word ?? ''
  const next = tokens[at + 1]?.word ?? ''
  const previous = tokens[at - 1]?.word ?? ''
  const led = DATE_LEADS.has(previous)
  const found = (date: Date | null, length: number): DateMatch | null =>
    date && { start: at, end: at + length, date }

  if ((word === 'עוד' || word === 'בעוד') && next === 'שבוע') return found(addDays(today, 7), 2)
  if ((word === 'بعد' || word === 'خلال') && next === 'اسبوع') return found(addDays(today, 7), 2)
  if (word === 'in' && next === 'a' && tokens[at + 2]?.word === 'week') {
    return found(addDays(today, 7), 3)
  }

  const numeric = /^(\d{1,2})([./])(\d{1,2})(?:\2(\d{4}|\d{2}))?$/.exec(word)
  if (numeric) {
    const [, day = '', separator, month = '', year] = numeric
    // "1.2" alone is more likely an exercise number than 1 February.
    const looksLikeNumber = separator === '.' && !year && day.length + month.length === 2
    if (looksLikeNumber && !led) return null
    return found(
      calendarDate(today, Number(day), Number(month) - 1, year ? Number(year) : undefined),
      1,
    )
  }

  if (/^\d{1,2}$/.test(word)) {
    const inTwoWords = MONTHS.get(`${next} ${tokens[at + 2]?.word ?? ''}`)
    if (inTwoWords !== undefined) return found(calendarDate(today, Number(word), inTwoWords), 3)
    for (const name of withoutPrefix(next, 'ב')) {
      const month = MONTHS.get(name)
      if (month !== undefined) return found(calendarDate(today, Number(word), month), 2)
    }
    return null
  }

  if (DAY_WORDS.has(previous) && word.length === 1 && WEEKDAY_LETTERS.includes(word)) {
    return found(nextWeekday(today, WEEKDAY_LETTERS.indexOf(word)), 1)
  }

  for (const name of withoutPrefix(word, 'בל')) {
    const relative = RELATIVE_DAYS.get(name)
    // "بعد غد", after tomorrow, is a day of its own.
    if (relative === 1 && previous === 'بعد') {
      return { start: at - 1, end: at + 1, date: addDays(today, 2) }
    }
    if (relative !== undefined) return found(addDays(today, relative), 1)
    const weekday = WEEKDAYS.get(name)
    if (weekday === undefined) continue
    // One that is also a number is a day only at the end of text that already
    // has another number.
    const plainlyADay =
      led ||
      name !== word ||
      !ALSO_NUMBERS.has(name) ||
      (at === tokens.length - 1 && tokens.some((token) => /^\d+$/.test(token.word)))
    if (plainlyADay) return found(nextWeekday(today, weekday), 1)
  }
  return null
}

/** The last date in the text, widened to swallow lead words such as "עד יום". */
function findDate(tokens: readonly Token[], today: Date): DateMatch | null {
  for (let at = tokens.length - 1; at >= 0; at--) {
    const match = dateAt(tokens, at, today)
    if (!match) continue
    let start = match.start
    while (start > 0 && DATE_LEADS.has(tokens[start - 1]?.word ?? '')) start--
    return { ...match, start }
  }
  return null
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

/** Campus shorthand → words that the course name must all contain. */
const NICKNAMES: ReadonlyMap<string, readonly string[]> = new Map([
  ['חדוא', ['חשבון', 'דיפרנציאלי']],
  ['אינפי', ['חשבון', 'אינפיניטסימלי']],
  ['מדמח', ['מדעי', 'המחשב']],
  ['ממת', ['מתמטיות']],
  ['מדר', ['משוואות', 'דיפרנציאליות']],
  // Subjects in Arabic, because the names of the courses are in Hebrew.
  ['فيزياء', ['פיסיקה']],
  ['فيزيا', ['פיסיקה']],
  ['كيمياء', ['כימיה']],
  ['كيميا', ['כימיה']],
  ['جبر', ['אלגברה']],
  ['حسبان', ['חשבון']],
  ['احتمالات', ['הסתברות']],
])

/** Words for the homework itself; they never name a course. */
const HOMEWORK_WORDS = new Set(
  'גיליון גליון תרגיל תרגול בית שיעורי מטלה עבודה רטוב יבש hw homework sheet exercise assignment wet dry وظيفه الوظيفه وظائف واجب الواجب ورقه تمرين تمارين شيت'.split(
    ' ',
  ),
)

const COURSE_LEADS = new Set(
  'של בקורס for in of في ماده بماده لماده مساق بمساق لمساق كورس بكورس'.split(' '),
)
const MIN_PREFIX = 3

/** Digits only, in the old six-digit style: 02340123 and 234123 are one course. */
function shortNumber(number: string): string {
  const digits = number.replace(/^0+/, '')
  // The eight-digit form adds a zero after the three-digit faculty part.
  return digits.length === 7 && digits.charAt(3) === '0'
    ? digits.slice(0, 3) + digits.slice(4)
    : digits
}

/** 2 = the exact word, 1 = its beginning, 0 = no match. */
function wordScore(typed: string, courseWord: string): 0 | 1 | 2 {
  for (const word of withoutPrefix(typed, 'בלהו')) {
    for (const target of withoutPrefix(courseWord, 'הובל')) {
      if (word === target) return 2
      // "2" also means a course numbered "2מ".
      if (/^\d+$/.test(word) && new RegExp(`^${word}[א-ת]+$`).test(target)) return 1
      if (word.length >= MIN_PREFIX && target.startsWith(word)) return 1
    }
  }
  return 0
}

function bestWordScore(typed: string, courseWords: readonly string[]): number {
  return Math.max(0, ...courseWords.map((word) => wordScore(typed, word)))
}

function tokenScore(word: string, course: { number: string; words: readonly string[] }): number {
  if (word === '' || HOMEWORK_WORDS.has(word)) return 0
  if (/^\d{5,}$/.test(word)) return shortNumber(word) === shortNumber(course.number) ? 2 : 0
  for (const name of withoutPrefix(word, 'בל')) {
    const needed = NICKNAMES.get(name)
    if (needed?.every((part) => bestWordScore(part, course.words) === 2)) {
      return 2
    }
  }
  return bestWordScore(word, course.words)
}

/** A run may start with a real word or a course number, not with "2" or "מ". */
function canStartCourse(word: string): boolean {
  return /^\d{5,}$/.test(word) || (word.length >= MIN_PREFIX && !/^\d/.test(word))
}

interface CourseMatch {
  start: number
  end: number
  ids: string[]
  score: number
}

/** The run of neighboring words that names a course best. */
function findCourse(
  tokens: readonly Token[],
  courses: readonly QuickAddCourse[],
): CourseMatch | null {
  const known = courses.map((course) => ({
    id: course.id,
    number: course.number,
    words: tokenize(course.name).map((token) => token.word),
  }))
  let best: CourseMatch | null = null

  for (let start = 0; start < tokens.length; start++) {
    if (!canStartCourse(tokens[start]?.word ?? '')) continue
    let running = known.map((course) => ({ course, score: 0 }))
    for (let end = start; end < tokens.length; end++) {
      const word = tokens[end]?.word ?? ''
      running = running.flatMap(({ course, score }) => {
        const gained = tokenScore(word, course)
        return gained > 0 ? [{ course, score: score + gained }] : []
      })
      if (running.length === 0) break
      const score = Math.max(...running.map((candidate) => candidate.score))
      if (best && score <= best.score) continue
      best = {
        start,
        end: end + 1,
        score,
        ids: running.filter((c) => c.score === score).map((c) => c.course.id),
      }
    }
  }

  if (best && best.start > 0 && COURSE_LEADS.has(tokens[best.start - 1]?.word ?? '')) best.start--
  return best
}

// ---------------------------------------------------------------------------

export function parseQuickAdd(
  text: string,
  courses: readonly QuickAddCourse[],
  today: Date,
): QuickAddResult {
  let tokens = tokenize(text)

  // The time goes first: "ראשון 23:59" then ends with its day, like "ראשון".
  const time = findTime(tokens)
  if (time) tokens = [...tokens.slice(0, time.start), ...tokens.slice(time.end)]

  const date = findDate(tokens, today)
  if (date) tokens = [...tokens.slice(0, date.start), ...tokens.slice(date.end)]

  const course = findCourse(tokens, courses)
  if (course) tokens = [...tokens.slice(0, course.start), ...tokens.slice(course.end)]

  const title = tokens
    .map((token) => token.raw)
    .join(' ')
    .replace(/^[\s,;:،؛–-]+|[\s,;:،؛–-]+$/g, '')
    .slice(0, VALIDATION_LIMITS.HOMEWORK_TITLE_MAX)

  return {
    title,
    courseIds: course?.ids ?? [],
    // A time on its own ("עד 23:59") means today.
    dueDate: date ? formatYmd(date.date) : time ? formatYmd(today) : '',
    dueTime: time?.time ?? '',
  }
}
