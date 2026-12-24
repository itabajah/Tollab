import { parseQuickAdd } from '@/domain/quickAdd'

// A Wednesday.
const TODAY = new Date(2026, 11, 23, 11, 50)

const COURSES = [
  { id: 'calc', name: 'חשבון דיפרנציאלי ואינטגרלי 2מ', number: '01040032' },
  { id: 'phys2', name: 'פיסיקה 2', number: '01140052' },
  { id: 'phys3', name: 'פיסיקה 3', number: '01140054' },
  { id: 'dig', name: 'מערכות ספרתיות ומבנה המחשב', number: '00440252' },
  { id: 'alg', name: 'אלגברה לינארית מ', number: '01040016' },
  { id: 'cs', name: 'מבוא למדעי המחשב מ', number: '02340114' },
  { id: 'os', name: 'Operating Systems', number: '02340123' },
]

const parse = (text: string, today = TODAY) => parseQuickAdd(text, COURSES, today)

describe('parseQuickAdd', () => {
  it('reads title, course and day from one line', () => {
    expect(parse('גיליון 9 חדו"א יום ראשון')).toEqual({
      title: 'גיליון 9',
      courseIds: ['calc'],
      dueDate: '2026-12-27',
      dueTime: '',
    })
    expect(parse('sheet 4 operating systems tomorrow')).toEqual({
      title: 'sheet 4',
      courseIds: ['os'],
      dueDate: '2026-12-24',
      dueTime: '',
    })
  })

  it('leaves out what was not mentioned', () => {
    expect(parse('')).toEqual({ title: '', courseIds: [], dueDate: '', dueTime: '' })
    expect(parse('  לקנות מחברת ')).toEqual({
      title: 'לקנות מחברת',
      courseIds: [],
      dueDate: '',
      dueTime: '',
    })
  })

  it('works in any order', () => {
    const expected = {
      title: 'תרגיל רטוב 3',
      courseIds: ['cs'],
      dueDate: '2026-12-24',
      dueTime: '',
    }
    expect(parse('מחר תרגיל רטוב 3 מדמ"ח')).toEqual(expected)
    expect(parse('מדמ״ח תרגיל רטוב 3 למחר')).toEqual(expected)
  })

  it('keeps the title within the saved limit', () => {
    expect(parse('א'.repeat(500)).title).toHaveLength(200)
  })
})

describe('parseQuickAdd dates', () => {
  it.each([
    ['גיליון 9 היום', '2026-12-23'],
    ['גיליון 9 מחרתיים', '2026-12-25'],
    ['גיליון 9 בעוד שבוע', '2026-12-30'],
    ['sheet 9 in a week', '2026-12-30'],
    ['גיליון 9 עד יום חמישי', '2026-12-24'],
    ["גיליון 9 יום א'", '2026-12-27'],
    ['גיליון 9 לראשון', '2026-12-27'],
    ['גיליון 9 ראשון', '2026-12-27'],
    ['גיליון 9 שבת', '2026-12-26'],
    ['sheet 9 due Mon', '2026-12-28'],
    ['גיליון 9 27.12', '2026-12-27'],
    ['גיליון 9 3/1', '2027-01-03'],
    ['גיליון 9 עד 3.1', '2027-01-03'],
    ['גיליון 9 03.01.2027', '2027-01-03'],
    ['גיליון 9 3/1/27', '2027-01-03'],
    ['גיליון 9 3 בינואר', '2027-01-03'],
    ['sheet 9 by 3 January', '2027-01-03'],
  ])('%s', (text, dueDate) => {
    const result = parse(text)
    expect(result.dueDate).toBe(dueDate)
    expect(result.title).toMatch(/^(גיליון|sheet) 9$/)
  })

  it("takes today's weekday as next week", () => {
    expect(parse('גיליון 9 יום רביעי').dueDate).toBe('2026-12-30')
  })

  it('takes a recent date without a year as late, not as next year', () => {
    expect(parse('גיליון 9 20.12').dueDate).toBe('2026-12-20')
    expect(parse('גיליון 9 28.12', new Date(2027, 0, 5)).dueDate).toBe('2026-12-28')
  })

  it('does not take ordinals, exercise numbers or impossible dates for dates', () => {
    expect(parse('גיליון ראשון')).toMatchObject({ title: 'גיליון ראשון', dueDate: '' })
    expect(parse('תרגיל שני חדו"א')).toMatchObject({ title: 'תרגיל שני', dueDate: '' })
    expect(parse('שאלה 1.2')).toMatchObject({ title: 'שאלה 1.2', dueDate: '' })
    expect(parse('גיליון 31.02')).toMatchObject({ title: 'גיליון 31.02', dueDate: '' })
  })
})

describe('parseQuickAdd times', () => {
  it.each([
    ['גיליון 9 חדו"א יום ראשון 23:59', '2026-12-27', '23:59'],
    ['גיליון 9 חדו"א ראשון 23:59', '2026-12-27', '23:59'],
    ['גיליון 9 חדו"א מחר בשעה 8:30', '2026-12-24', '08:30'],
    ['גיליון 9 חדו"א מחר ב-14:00', '2026-12-24', '14:00'],
    ['גיליון 9 חדו"א עד 12:00 ביום חמישי', '2026-12-24', '12:00'],
    ['גיליון 9 חדו"א מחר עד חצות', '2026-12-24', '23:59'],
    ['גיליון 9 calc27 tomorrow at 8:30pm', '2026-12-24', '20:30'],
    ['גיליון 9 calc27 tomorrow 12am', '2026-12-24', '00:00'],
  ])('%s', (text, dueDate, dueTime) => {
    const courses = [...COURSES, { id: 'calc27', name: 'Calc27', number: '' }]
    const result = parseQuickAdd(text, courses, TODAY)
    expect(result).toMatchObject({ title: 'גיליון 9', dueDate, dueTime })
    expect(result.courseIds).toHaveLength(1)
  })

  it('takes a time without a day as today', () => {
    expect(parse('גיליון 9 עד 23:59')).toMatchObject({
      title: 'גיליון 9',
      dueDate: '2026-12-23',
      dueTime: '23:59',
    })
  })

  it('leaves impossible times and plain numbers in the title', () => {
    expect(parse('גיליון 25:00')).toMatchObject({ title: 'גיליון 25:00', dueTime: '' })
    expect(parse('גיליון 9 מחר')).toMatchObject({ title: 'גיליון 9', dueTime: '' })
  })
})

describe('parseQuickAdd courses', () => {
  it.each([
    ['גיליון 9 חדוא', 'calc'],
    ['גיליון 9 בחדו״א 2', 'calc'],
    ['גיליון 9 חשבון דיפרנציאלי', 'calc'],
    ['גיליון 9 פיזיקה 2', 'phys2'],
    ['גיליון 9 של פיסיקה 3', 'phys3'],
    ['גיליון 9 אלגברה', 'alg'],
    ['גיליון 9 ליניארית', 'alg'],
    ['גיליון 9 ספרתיות', 'dig'],
    ['גיליון 9 מבוא למדעי המחשב', 'cs'],
    ['גיליון 9 234123', 'os'],
    ['גיליון 9 02340123', 'os'],
    ['גיליון 9 104032', 'calc'],
    ['גיליון 9 oper', 'os'],
  ])('%s', (text, id) => {
    expect(parse(text)).toEqual({ title: 'גיליון 9', courseIds: [id], dueDate: '', dueTime: '' })
  })

  it('returns every candidate when the name is unclear', () => {
    expect(parse('פיסיקה גיליון 9')).toEqual({
      title: 'גיליון 9',
      courseIds: ['phys2', 'phys3'],
      dueDate: '',
      dueTime: '',
    })
  })

  it('does not match a course from a homework word or a number alone', () => {
    expect(parse('תרגיל בית 2').courseIds).toEqual([])
    expect(
      parseQuickAdd('sheet 2', [{ id: 'x', name: 'Sheet Metal 2', number: '' }], TODAY),
    ).toEqual({ title: 'sheet 2', courseIds: [], dueDate: '', dueTime: '' })
  })
})

describe('parseQuickAdd in Arabic', () => {
  it('reads title, course, day and time from one line', () => {
    expect(parse('وظيفة 9 فيزياء 2 يوم الأحد 23:59')).toEqual({
      title: 'وظيفة 9',
      courseIds: ['phys2'],
      dueDate: '2026-12-27',
      dueTime: '23:59',
    })
    expect(parse('ورقة 4 בפיזיקה 3 للخميس')).toMatchObject({
      title: 'ورقة 4',
      courseIds: ['phys3'],
      dueDate: '2026-12-24',
    })
    expect(parse('تسليم تمرين 2 بمادة الجبر بكرا')).toMatchObject({
      title: 'تسليم تمرين 2',
      courseIds: ['alg'],
      dueDate: '2026-12-24',
    })
  })

  it.each([
    ['اليوم', '2026-12-23'],
    ['بكرا', '2026-12-24'],
    ['لبكرة', '2026-12-24'],
    ['غدًا', '2026-12-24'],
    ['بعد غد', '2026-12-25'],
    ['بعد بكرا', '2026-12-25'],
    ['بعد أسبوع', '2026-12-30'],
    ['الأحد', '2026-12-27'],
    ['يوم الاحد', '2026-12-27'],
    ['حتى يوم الإثنين', '2026-12-28'],
    ['الثلاثاء', '2026-12-29'],
    ['بالأربعاء', '2026-12-30'],
    ['لحد الخميس', '2026-12-24'],
    ['الجمعة', '2026-12-25'],
    ['للسبت', '2026-12-26'],
    ['7 شباط', '2027-02-07'],
    ['7 كانون الثاني', '2027-01-07'],
    ['٧ كانون الثاني', '2027-01-07'],
    ['3 مارس', '2027-03-03'],
    ['٧/٢', '2027-02-07'],
  ])('understands %s', (day, dueDate) => {
    expect(parse(`وظيفة 3 ${day}`)).toMatchObject({ title: 'وظيفة 3', dueDate })
  })

  it.each([
    ['الساعة 14:00', '14:00'],
    ['حتى ١٤:٠٠', '14:00'],
    ['حتى منتصف الليل', '23:59'],
    ['بنص الليل', '23:59'],
  ])('understands the time in %s', (time, dueTime) => {
    expect(parse(`وظيفة 3 يوم الأحد ${time}`)).toMatchObject({
      title: 'وظيفة 3',
      dueDate: '2026-12-27',
      dueTime,
    })
  })

  it('keeps words that only look like a day', () => {
    expect(parse('سؤال احد الطلاب')).toMatchObject({ title: 'سؤال احد الطلاب', dueDate: '' })
  })
})
