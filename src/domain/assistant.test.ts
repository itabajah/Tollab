import {
  applyChange,
  assistantView,
  mayBeFromFile,
  readAnswer,
  replySoFar,
  type AssistantChange,
  type ChangeOutcome,
} from './assistant'
import { semesterSchema, type Semester } from './model'

// A Wednesday.
const NOW = new Date(2026, 11, 23, 18, 0)

const semester = semesterSchema.parse({
  id: 's',
  name: 'Winter',
  courses: [
    {
      id: 'algo',
      name: 'Algorithms',
      color: '#123456',
      grade: '93',
      notes: 'private note',
      exams: { moedA: '2027-02-14', moedAStart: '09:00', moedAEnd: '12:00' },
      homework: [
        { id: 'h1', title: 'HW 1', dueDate: '2026-12-21', notes: 'secret' },
        { id: 'h2', title: 'HW 2', dueDate: '2026-12-28', dueTime: '23:59' },
      ],
    },
  ],
  studyPlan: { hours: { 'algo:A': 20 } },
})

function made(outcome: ChangeOutcome) {
  if (!outcome.ok) throw new Error(outcome.problem)
  return outcome
}
const apply = (change: AssistantChange, to: Semester = semester) =>
  made(applyChange(to, change, NOW))

describe('readAnswer', () => {
  it('reads an object, and a text with one in it', () => {
    const answer = { reply: ' Hi ', changes: [], choices: ['Yes', ' '] }
    const read = { reply: 'Hi', changes: [], unreadable: 0, choices: ['Yes'], lookup: [] }
    expect(readAnswer(answer)).toEqual(read)
    expect(readAnswer('```json\n' + JSON.stringify(answer) + '\n```')).toEqual(read)
  })

  it('keeps the changes it can use and counts the others', () => {
    const answer = readAnswer({
      reply: 'Done',
      changes: [
        { type: 'day_off', date: '2026-12-25' },
        { type: 'day_off', date: 'Friday' },
        { type: 'send_email' },
      ],
    })
    expect(answer?.changes).toEqual([{ type: 'day_off', date: '2026-12-25', off: true }])
    expect(answer?.unreadable).toBe(2)
  })

  it('takes null for something that is not known', () => {
    const rules = { type: 'homework_rules', course: 'algo', name: 'HW', total: 10, weight: null }
    expect(readAnswer({ reply: '', changes: [rules] })?.changes).toEqual([
      { type: 'homework_rules', course: 'algo', name: 'HW', total: 10 },
    ])
  })

  it('is null for anything else', () => {
    expect(readAnswer('Sorry, no')).toBeNull()
    expect(readAnswer('{broken}')).toBeNull()
    expect(readAnswer(null)).toBeNull()
  })
})

describe('assistantView', () => {
  const view = assistantView(semester, NOW, 'en')

  it('tells the date with its weekday, so that it is never worked out', () => {
    expect(view.now).toBe('2026-12-23 Wednesday 18:00')
    expect(view.days[4]).toBe('Sunday 2026-12-27')
    expect(view.courses[0]!.homework).toEqual([
      { id: 'h1', title: 'HW 1', due_date: '2026-12-21', due_day: 'Monday', late: true },
      { id: 'h2', title: 'HW 2', due_date: '2026-12-28', due_day: 'Monday', due_time: '23:59' },
    ])
    expect(view.exams[0]).toMatchObject({ id: 'algo:A', day: 'Sunday', study_hours: 20 })
  })

  it('never holds grades or notes', () => {
    const text = JSON.stringify(view)
    expect(text).not.toMatch(/93|private|secret|grade|note/)
  })
})

describe('applyChange', () => {
  it('adds, edits, finishes and deletes homework', () => {
    const added = apply({
      type: 'add_homework',
      course: 'algo',
      title: 'HW 3',
      due_date: '2027-01-03',
      due_time: '',
    })
    expect(added.semester.courses[0]!.homework[2]).toMatchObject({
      title: 'HW 3',
      dueDate: '2027-01-03',
      completed: false,
    })
    const edited = apply({ type: 'edit_homework', homework: 'h2', due_date: '2026-12-30' })
    expect(edited.effect).toMatchObject({ action: 'edited', title: 'HW 2', dueTime: '23:59' })
    const done = apply({ type: 'finish_homework', homework: 'h1', done: true })
    expect(done.semester.courses[0]!.homework[0]).toMatchObject({
      completed: true,
      notes: 'secret',
    })
    const deleted = apply({ type: 'delete_homework', homework: 'h1' })
    expect(deleted.semester.courses[0]!.homework.map(({ id }) => id)).toEqual(['h2'])
    // The semester it started from is untouched.
    expect(semester.courses[0]!.homework).toHaveLength(2)
  })

  it('refuses what is not there and what changes nothing', () => {
    const problem = (change: AssistantChange) => {
      const outcome = applyChange(semester, change, NOW)
      return outcome.ok ? null : outcome.problem
    }
    expect(problem({ type: 'delete_homework', homework: 'x' })).toBe('notFound')
    expect(problem({ type: 'finish_homework', homework: 'x', done: true })).toBe('notFound')
    expect(problem({ type: 'exam_hours', exam: 'x', hours: 3 })).toBe('notFound')
    expect(problem({ type: 'exam_date', course: 'x', exam: 'A', date: '2027-02-14' })).toBe(
      'notFound',
    )
    expect(
      problem({ type: 'add_homework', course: 'x', title: 'a', due_date: '', due_time: '' }),
    ).toBe('notFound')
    expect(problem({ type: 'finish_homework', homework: 'h1', done: false })).toBe(
      'nothingToChange',
    )
    expect(problem({ type: 'day_off', date: '2026-12-25', off: false })).toBe('nothingToChange')
    expect(problem({ type: 'exam_hours', exam: 'algo:A', hours: 20 })).toBe('nothingToChange')
    expect(problem({ type: 'weekday_hours', weekday: 0, hours: 4 })).toBe('nothingToChange')
    expect(problem({ type: 'exam_date', course: 'algo', exam: 'A', date: '2027-02-14' })).toBe(
      'nothingToChange',
    )
  })

  it('moves an exam, and drops the times that no longer hold', () => {
    const moved = apply({ type: 'exam_date', course: 'algo', exam: 'A', date: '2027-02-16' })
    expect(moved.semester.courses[0]!.exams).toMatchObject({
      moedA: '2027-02-16',
      moedAStart: '',
      moedAEnd: '',
    })
    const later = apply({
      type: 'exam_date',
      course: 'algo',
      exam: 'A',
      date: '2027-02-14',
      start: '13:00',
    })
    expect(later.semester.courses[0]!.exams).toMatchObject({ moedAStart: '13:00', moedAEnd: '' })
    const second = apply({ type: 'exam_date', course: 'algo', exam: 'B', date: '2027-03-09' })
    expect(second.semester.courses[0]!.exams).toMatchObject({
      moedA: '2027-02-14',
      moedAEnd: '12:00',
      moedB: '2027-03-09',
    })
  })

  it('adds several midterms to one course, and moves the one it is told to', () => {
    const change = { type: 'exam_date', course: 'algo', exam: 'midterm' } as const
    const one = apply({ ...change, date: '2027-01-07', start: '17:30' })
    const two = apply({ ...change, date: '2027-01-21' }, one.semester)
    expect(two.semester.courses[0]!.midterms).toMatchObject([
      { date: '2027-01-07', start: '17:30' },
      { date: '2027-01-21', start: '' },
    ])

    const { exams } = assistantView(two.semester, NOW, 'en')
    const { id } = exams.find(({ date }) => date === '2027-01-21')!
    const moved = apply({ ...change, exam: id!, date: '2027-01-22' }, two.semester)
    expect(moved.semester.courses[0]!.midterms.map(({ date }) => date)).toEqual([
      '2027-01-07',
      '2027-01-22',
    ])
    expect(moved.effect).toMatchObject({ exam: 'midterm', date: '2027-01-22' })
  })

  it('adds no second midterm on the same day, only its hour', () => {
    const change = {
      type: 'exam_date',
      course: 'algo',
      exam: 'midterm',
      date: '2027-01-07',
    } as const
    const { semester: added } = apply(change)
    expect(applyChange(added, change, NOW)).toEqual({ ok: false, problem: 'nothingToChange' })
    const timed = apply({ ...change, start: '17:30' }, added)
    expect(timed.semester.courses[0]!.midterms).toMatchObject([{ start: '17:30' }])
  })

  it('finds a final by its id, and refuses an exam that isn’t there', () => {
    const change = { type: 'exam_date', course: 'algo', date: '2027-02-16' } as const
    const { exams } = apply({ ...change, exam: 'algo:A' }).semester.courses[0]!
    expect(exams.moedA).toBe('2027-02-16')
    expect(applyChange(semester, { ...change, exam: 'x' }, NOW)).toEqual({
      ok: false,
      problem: 'notFound',
    })
  })

  it('changes the study plan and says where the hours went', () => {
    const off = apply({ type: 'day_off', date: '2026-12-25', off: true })
    expect(off.semester.studyPlan.daysOff).toEqual(['2026-12-25'])
    if (off.effect.kind !== 'dayOff') throw new Error(off.effect.kind)
    const hours = off.effect.shift.days.reduce((total, day) => total + day.hours, 0)
    expect(hours).toBe(0)
    const back = apply({ type: 'day_off', date: '2026-12-25', off: false }, off.semester)
    expect(back.semester.studyPlan.daysOff).toEqual([])
    const more = apply({ type: 'exam_hours', exam: 'algo:A', hours: 30 })
    expect(more.semester.studyPlan.hours['algo:A']).toBe(30)
    const sunday = apply({ type: 'weekday_hours', weekday: 0, hours: 0 })
    expect(sunday.semester.studyPlan.hoursByWeekday).toEqual([0, 4, 4, 4, 4, 4, 4])
  })

  it('saves the homework rules, and which homework they are about', () => {
    const rules: AssistantChange = {
      type: 'homework_rules',
      course: 'algo',
      name: 'HW',
      total: 10,
      required: 8,
      weight: 15,
      rule: 'magen',
    }
    const { semester: ruled, effect } = apply(rules)
    const { homeworkGroups, homework } = ruled.courses[0]!
    expect(homeworkGroups).toMatchObject([{ name: 'HW', total: 10, required: 8, weight: 15 }])
    expect(homework.every(({ groupId }) => groupId === homeworkGroups[0]!.id)).toBe(true)
    expect(effect).toMatchObject({ kind: 'homeworkRules', course: 'Algorithms', rule: 'magen' })
    // Known rules are filled in, not added beside.
    const more = apply({ type: 'homework_rules', course: 'algo', name: 'hw', required: 7 }, ruled)
    expect(more.semester.courses[0]!.homeworkGroups).toMatchObject([
      { name: 'HW', total: 10, required: 7, weight: 15, rule: 'magen' },
    ])
    // New homework of that kind counts right away.
    const added = apply(
      { type: 'add_homework', course: 'algo', title: 'HW 3', due_date: '', due_time: '' },
      ruled,
    )
    expect(added.semester.courses[0]!.homework[2]!.groupId).toBe(homeworkGroups[0]!.id)

    const problem = (change: AssistantChange) => {
      const outcome = applyChange(ruled, change, NOW)
      return outcome.ok ? null : outcome.problem
    }
    expect(problem(rules)).toBe('nothingToChange')
    expect(problem({ ...rules, required: 11 })).toBe('impossible')
    expect(problem({ type: 'homework_rules', course: 'algo', name: 'Quiz' })).toBe(
      'nothingToChange',
    )
    expect(assistantView(ruled, NOW, 'en').courses[0]).toMatchObject({
      homework_rules: [{ name: 'HW', total: 10, required: 8, weight: 15, rule: 'magen' }],
    })
  })

  it('saves the exam grade that homework needs', () => {
    const { semester: next } = apply({ type: 'min_exam', course: 'algo', grade: 50 })
    expect(next.courses[0]!.homeworkMinExam).toBe(50)
  })

  it('does not add the same homework twice', () => {
    const outcome = applyChange(
      semester,
      {
        type: 'add_homework',
        course: 'algo',
        title: 'hw 2 ',
        due_date: '2026-12-28',
        due_time: '',
      },
      NOW,
    )
    expect(outcome).toEqual({ ok: false, problem: 'nothingToChange' })
  })
})

describe('replySoFar', () => {
  it('is what is written of the reply, and nothing else', () => {
    expect(replySoFar('{"re')).toBe('')
    expect(replySoFar('{"reply": "Hi \\"yo')).toBe('Hi "yo')
    expect(replySoFar('{"reply": "Line\\nnext\\')).toBe('Line\nnext')
    expect(replySoFar('{"reply": "a\\u05d0\\u05')).toBe('aא')
    expect(replySoFar('{"reply": "ok", "changes": [{"title": "x')).toBe('ok')
  })
})

describe('classes, recordings and new courses', () => {
  const base = semesterSchema.parse({
    id: 's',
    name: 'Winter 2026-2027',
    startDate: '2026-10-28',
    endDate: '2027-01-28',
    courses: [
      {
        id: 'algo',
        name: 'Algorithms',
        number: '02340247',
        color: '#123456',
        schedule: [
          { id: 'c1', day: 3, start: '10:30', end: '12:30', type: 'lecture', room: 'Taub 1' },
          { id: 'c2', day: 4, start: '23:00', end: '01:00' },
        ],
        recordings: {
          tabs: [
            {
              id: 'lectures',
              name: 'Lectures',
              items: [
                { id: 'r1', name: 'One', videoLink: 'https://secret.example/1', watched: true },
                { id: 'r2', name: 'Two' },
              ],
            },
          ],
        },
      },
      { id: 'bio', name: 'Biology', color: '#123456' },
    ],
  })
  const change = (item: AssistantChange) => applyChange(base, item, NOW)
  const move = (fields: object) =>
    change({ type: 'class_time', course: 'algo', class: 'c1', ...fields })
  const slot = (outcome: ChangeOutcome, id = 'c1') =>
    made(outcome).semester.courses[0]!.schedule.find((item) => item.id === id)

  it('shows classes with ids and recordings without links', () => {
    const text = JSON.stringify(assistantView(base, NOW, 'en'))
    expect(text).toContain('"id":"c1","day":"Wednesday","time":"10:30-12:30"')
    expect(text).toContain('"id":"r1","name":"One","list":"Lectures","watched":true')
    expect(text).not.toContain('secret.example')
    expect(text).not.toContain('can_look_up_courses')
    expect(text).toContain('"exams_moed_a":"2027-02-01 to 2027-02-25"')
    expect(assistantView(base, NOW, 'en', undefined, true)).toHaveProperty(
      'can_look_up_courses',
      true,
    )
  })

  it('leaves out recordings that were watched first when there are too many', () => {
    const many = structuredClone(base)
    many.courses[0]!.recordings.tabs[0]!.items = Array.from({ length: 100 }, (_, i) => ({
      ...base.courses[0]!.recordings.tabs[0]!.items[0]!,
      id: `r${i}`,
      watched: i < 50,
    }))
    const [course] = assistantView(many, NOW, 'en').courses
    const { recordings, recordings_not_shown } = course as unknown as {
      recordings: { watched?: boolean }[]
      recordings_not_shown: number
    }
    expect(recordings).toHaveLength(80)
    expect(recordings.filter(({ watched }) => !watched)).toHaveLength(50)
    expect(recordings_not_shown).toBe(20)
  })

  it('keeps a whole degree of recordings, with links for names, small enough to send', () => {
    const huge = structuredClone(base)
    const [course] = huge.courses
    huge.courses = Array.from({ length: 12 }, (_, c) => {
      const copy = structuredClone(course!)
      copy.recordings.tabs[0]!.items = Array.from({ length: 300 }, (_, i) => ({
        ...course!.recordings.tabs[0]!.items[0]!,
        id: `recording-${c}-${i}`,
        name: `https://video.example/${i} ${'a long name '.repeat(100)}`,
      }))
      return { ...copy, id: `c${c}` }
    })
    const text = JSON.stringify(assistantView(huge, NOW, 'en'))
    expect(text).not.toContain('video.example')
    // The server refuses 120,000 characters, and the catalog and the chat come on top.
    expect(text.length).toBeLessThan(80_000)
  })

  it('moves a class, as long as before unless its end is given', () => {
    expect(slot(move({ day: 'Monday', start: '12:00' }))).toMatchObject({
      day: 1,
      start: '12:00',
      end: '14:00',
      room: 'Taub 1',
    })
    expect(slot(move({ end: '13:30' }))).toMatchObject({ day: 3, start: '10:30', end: '13:30' })
    expect(
      slot(change({ type: 'class_time', course: 'algo', class: 'c2', day: 'Friday' }), 'c2'),
    ).toMatchObject({ day: 5, start: '23:00', end: '01:00' })
  })

  it.each([
    [{ start: '23:00' }, 'impossible'],
    [{ end: '09:00' }, 'impossible'],
    [{ day: 'Wednesday', start: '10:30' }, 'nothingToChange'],
    [{ class: 'c9', day: 'Monday' }, 'notFound'],
    [{ course: 'bio', day: 'Monday' }, 'notFound'],
  ])('does not move a class with %j', (fields, problem) => {
    expect(move(fields)).toEqual({ ok: false, problem })
  })

  it('marks recordings, and only those that change', () => {
    const outcome = made(
      change({ type: 'watch_recordings', recordings: ['r1', 'r2'], watched: true }),
    )
    expect(outcome.effect).toMatchObject({ kind: 'recordings', names: ['Two'], watched: true })
    const [tab] = outcome.semester.courses[0]!.recordings.tabs
    expect(tab!.items.map(({ watched }) => watched)).toEqual([true, true])
    expect(tab!.items[0]!.videoLink).toBe('https://secret.example/1')
    expect(change({ type: 'watch_recordings', recordings: ['r1'], watched: true })).toMatchObject({
      problem: 'nothingToChange',
    })
    expect(
      change({ type: 'watch_recordings', recordings: ['r2', 'made-up'], watched: true }),
    ).toMatchObject({ problem: 'notFound' })
  })

  it('adds only a course that comes from the catalog, once', () => {
    const add = { type: 'add_course', number: '02340123', group: '' } as const
    expect(change(add)).toEqual({ ok: false, problem: 'notFound' })
    const course = { ...base.courses[1]!, id: 'os', name: 'Systems', number: '02340123' }
    const added = { course, someStudents: false }
    const outcome = made(applyChange(base, add, NOW, added))
    expect(outcome.semester.courses.map(({ id }) => id)).toEqual(['algo', 'bio', 'os'])
    expect(
      applyChange(outcome.semester, add, NOW, { ...added, course: { ...course, id: 'x' } }),
    ).toEqual({ ok: false, problem: 'nothingToChange' })
  })

  it('takes the dates of the semester along only when it has none', () => {
    const course = { ...base.courses[1]!, id: 'os', name: 'Systems', number: '02340123' }
    const dates = { startDate: '2026-11-01', endDate: '2027-01-20', daysOff: [] }
    const add = { type: 'add_course', number: '02340123', group: '' } as const
    const start = (semester: Semester) =>
      made(applyChange(semester, add, NOW, { course, dates, someStudents: false })).semester
        .startDate
    expect(start(base)).toBe('2026-10-28')
    expect(start({ ...base, startDate: '', endDate: '' })).toBe('2026-11-01')
  })

  it('treats classes and courses after a file as if they came from it', () => {
    for (const item of [
      { type: 'class_time', course: 'algo', class: 'c1', day: 'Monday' },
      { type: 'add_course', number: '02340123', group: '' },
    ] as const)
      expect(mayBeFromFile(item, 'Monday', base.courses, NOW)).toBe(true)
  })
})
