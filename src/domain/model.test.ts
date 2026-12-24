import {
  appDataSchema,
  calendarSettingsSchema,
  clampText,
  courseSchema,
  customExamSchema,
  homeworkSchema,
  profileMetaSchema,
  recordingTabSchema,
  scheduleSlotSchema,
  semesterSchema,
  settingsSchema,
  createDefaultRecordingTabs,
  createEmptyAppData,
  PROTECTED_TAB_IDS,
} from './model'

describe('scheduleSlotSchema', () => {
  it('accepts a valid slot', () => {
    const slot = scheduleSlotSchema.parse({ day: 0, start: '08:30', end: '10:30' })
    expect(slot).toMatchObject({ day: 0, start: '08:30', end: '10:30' })
  })

  it.each([
    [{ day: 7, start: '08:00', end: '09:00' }],
    [{ day: -1, start: '08:00', end: '09:00' }],
    [{ day: 1.5, start: '08:00', end: '09:00' }],
    [{ day: 0, start: '8:00', end: '09:00' }],
    [{ day: 0, start: '08:00', end: '9pm' }],
  ])('rejects invalid slot %j', (bad) => {
    expect(scheduleSlotSchema.safeParse(bad).success).toBe(false)
  })
})

describe('homeworkSchema', () => {
  it('fills defaults for optional fields', () => {
    const hw = homeworkSchema.parse({ id: 'h1', title: 'Ex 1' })
    expect(hw).toEqual({
      id: 'h1',
      title: 'Ex 1',
      dueDate: '',
      dueTime: '',
      groupId: '',
      mark: null,
      completed: false,
      notes: '',
      links: [],
    })
  })

  it('keeps a valid dueDate and coerces an invalid one to empty', () => {
    expect(homeworkSchema.parse({ id: 'h', title: 't', dueDate: '' }).dueDate).toBe('')
    expect(homeworkSchema.parse({ id: 'h', title: 't', dueDate: '2025-06-30' }).dueDate).toBe(
      '2025-06-30',
    )
    // Malformed and shape-valid-but-impossible dates coerce to '' (not a hard
    // reject) so one bad date can't sink the whole profile on read.
    expect(homeworkSchema.parse({ id: 'h', title: 't', dueDate: '30-06-2025' }).dueDate).toBe('')
    expect(homeworkSchema.parse({ id: 'h', title: 't', dueDate: '2026-02-31' }).dueDate).toBe('')
  })
})

describe('text limits', () => {
  it('reads homework with a blank title or over-long fields', () => {
    const hw = homeworkSchema.parse({
      id: 'h',
      title: '',
      notes: 'n'.repeat(6000),
      links: [{ url: 'https://x.co/' + 'a'.repeat(3000) }],
    })
    expect(hw.title).toBe('Untitled')
    expect(hw.notes).toHaveLength(5000)
    expect(hw.links[0]!.url).toHaveLength(2048)
    expect(homeworkSchema.parse({ id: 'h', title: 't'.repeat(201) }).title).toHaveLength(200)
  })

  it('reads a recording tab with a blank or over-long name', () => {
    expect(recordingTabSchema.parse({ id: 't', name: '' }).name).toBe('Tab')
    expect(recordingTabSchema.parse({ id: 't', name: 'x'.repeat(60) }).name).toHaveLength(50)
  })

  it('does not cut an emoji in half', () => {
    expect(clampText('ab😀', 3)).toBe('ab')
    expect(clampText('ab😀', 4)).toBe('ab😀')
  })
})

describe('courseSchema', () => {
  it('fills all optional fields and default recording tabs', () => {
    const course = courseSchema.parse({ id: 'c1', name: 'Calculus 1', color: 'hsl(0, 45%, 50%)' })
    expect(course.number).toBe('')
    expect(course.exams).toMatchObject({ moedA: '', moedB: '' })
    expect(course.schedule).toEqual([])
    expect(course.homework).toEqual([])
    expect(course.recordings.tabs.map((t) => t.id)).toEqual(['lectures', 'tutorials'])
    expect(course.homeworkSort).toBe('date_asc')
    expect(course.recordingsSort).toEqual({})
    expect(course.showCompletedHomework).toBe(true)
  })

  it('requires a non-empty name', () => {
    expect(courseSchema.safeParse({ id: 'c', name: '', color: 'x' }).success).toBe(false)
  })

  it('shortens over-long text instead of rejecting the whole course', () => {
    const course = courseSchema.parse({
      id: 'c',
      name: 'x'.repeat(101),
      color: 'x',
      number: '1'.repeat(30),
      points: '1'.repeat(30),
      lecturer: 'L'.repeat(300),
      notes: 'n'.repeat(6000),
    })
    expect(course.name).toHaveLength(100)
    expect(course.number).toHaveLength(20)
    expect(course.points).toHaveLength(10)
    expect(course.lecturer).toHaveLength(200)
    expect(course.notes).toHaveLength(5000)
  })

  it('keeps per-tab recording sort orders', () => {
    const course = courseSchema.parse({
      id: 'c1',
      name: 'Algo',
      color: 'hsl(137, 45%, 50%)',
      recordingsSort: { lectures: 'name_asc' },
    })
    expect(course.recordingsSort.lectures).toBe('name_asc')
  })
})

describe('recordingTabSchema', () => {
  it('defaults items to empty', () => {
    expect(recordingTabSchema.parse({ id: 'lectures', name: 'Lectures' }).items).toEqual([])
  })
})

describe('customExamSchema', () => {
  it('requires name and a real calendar date', () => {
    expect(customExamSchema.safeParse({ id: 'x', name: '', date: '2025-01-01' }).success).toBe(
      false,
    )
    expect(customExamSchema.safeParse({ id: 'x', name: 'Quiz', date: 'nope' }).success).toBe(false)
    // Shape-valid but impossible dates are rejected too (required field, can't coerce).
    expect(customExamSchema.safeParse({ id: 'x', name: 'Quiz', date: '2026-02-31' }).success).toBe(
      false,
    )
    const exam = customExamSchema.parse({ id: 'x', name: 'Quiz 1', date: '2025-01-20' })
    expect(exam.label).toBe('')
  })

  it('shortens a label to 30 chars', () => {
    expect(
      customExamSchema.parse({ id: 'x', name: 'Q', date: '2025-01-01', label: 'x'.repeat(31) })
        .label,
    ).toHaveLength(30)
  })
})

describe('calendarSettingsSchema', () => {
  it('defaults to 08:00-20:00, Sunday-Friday', () => {
    expect(calendarSettingsSchema.parse({})).toEqual({
      startHour: 8,
      endHour: 20,
      visibleDays: [0, 1, 2, 3, 4, 5],
    })
  })

  it('rejects out-of-range hours', () => {
    expect(calendarSettingsSchema.safeParse({ startHour: 24 }).success).toBe(false)
    expect(calendarSettingsSchema.safeParse({ endHour: 25 }).success).toBe(false)
  })
})

describe('semesterSchema', () => {
  it('fills exam-mode defaults', () => {
    const semester = semesterSchema.parse({ id: 's1', name: 'Winter 2025-2026' })
    expect(semester.examViewMode).toBe('auto')
    expect(semester.hiddenExamIds).toEqual([])
    expect(semester.customExams).toEqual([])
    expect(semester.courses).toEqual([])
  })
})

describe('settingsSchema', () => {
  it('matches legacy defaults', () => {
    expect(settingsSchema.parse({})).toEqual({
      theme: 'light',
      themeFromDevice: false,
      colorTheme: 'colorful',
      baseColorHue: 200,
      showCompleted: false,
      showWatchedRecordings: false,
    })
  })
})

describe('appDataSchema / factories', () => {
  it('parses a complete empty app data', () => {
    const data = createEmptyAppData('2026-07-04T00:00:00.000Z')
    const parsed = appDataSchema.parse(data)
    expect(parsed.semesters).toEqual([])
    expect(parsed.lastModified).toBe('2026-07-04T00:00:00.000Z')
  })

  it('rejects app data without lastModified', () => {
    expect(appDataSchema.safeParse({ semesters: [], settings: {} }).success).toBe(false)
  })
})

describe('createDefaultRecordingTabs', () => {
  it('creates protected lectures + tutorials tabs', () => {
    const tabs = createDefaultRecordingTabs()
    expect(tabs).toEqual([
      { id: 'lectures', name: 'Lectures', items: [] },
      { id: 'tutorials', name: 'Tutorials', items: [] },
    ])
    expect(PROTECTED_TAB_IDS).toEqual(['lectures', 'tutorials'])
  })
})

describe('profileMetaSchema', () => {
  it('caps profile name at 50 chars', () => {
    expect(profileMetaSchema.safeParse({ id: 'p', name: 'x'.repeat(51) }).success).toBe(false)
    expect(profileMetaSchema.safeParse({ id: 'p', name: 'Default' }).success).toBe(true)
  })
})

describe('data saved before class details existed', () => {
  const oldCourse = {
    id: 'c1',
    name: 'Algo',
    color: 'red',
    exams: { moedA: '2026-07-20', moedB: '' },
    schedule: [
      { day: 1, start: '10:30', end: '12:30' },
      { day: 1, start: '10:30', end: '12:30' },
      { day: 3, start: '08:30', end: '10:30' },
    ],
    homework: [{ id: 'h1', title: 'Wet 1', dueDate: '2026-07-01' }],
  }

  it('gets empty details and the same class ids on every load', () => {
    const course = courseSchema.parse(oldCourse)
    expect(course.schedule.map((s) => s.id)).toEqual([
      '1-10:30-12:30',
      '1-10:30-12:30#2',
      '3-08:30-10:30',
    ])
    expect(course.schedule[0]).toMatchObject({
      type: 'other',
      title: '',
      room: '',
      source: 'manual',
    })
    expect(course.homework[0]!.dueTime).toBe('')
    expect(course.exams.moedAStart).toBe('')
    expect(courseSchema.parse(course)).toEqual(course)
  })

  it('never gives a class an id that another class already has', () => {
    const slot = { day: 1, start: '10:30', end: '12:30' }
    const { schedule } = courseSchema.parse({
      ...oldCourse,
      schedule: [slot, { ...slot, id: '1-10:30-12:30' }],
    })
    expect(schedule.map((s) => s.id)).toEqual(['1-10:30-12:30#2', '1-10:30-12:30'])
  })
})

describe('new detail fields', () => {
  it('drops times without a date and values it cannot read', () => {
    const hw = homeworkSchema.parse({ id: 'h', title: 't', dueDate: '', dueTime: '23:59' })
    expect(hw.dueTime).toBe('')
    expect(
      homeworkSchema.parse({ id: 'h', title: 't', dueDate: '2026-07-01', dueTime: '25:00' })
        .dueTime,
    ).toBe('')
    const course = courseSchema.parse({
      id: 'c',
      name: 'C',
      color: '',
      exams: { moedA: '2026-07-20', moedAStart: '09:00', moedBStart: '09:00' },
      schedule: [{ day: 0, start: '08:30', end: '10:30', type: 'hologram', source: '?' }],
    })
    expect(course.exams).toMatchObject({ moedAStart: '09:00', moedBStart: '' })
    expect(course.schedule[0]).toMatchObject({ type: 'other', source: 'manual' })
  })

  it('keeps semester days off valid, unique and in order', () => {
    const semester = semesterSchema.parse({
      id: 's',
      name: 'S',
      term: 'nonsense',
      daysOff: ['2026-05-21', 'x', '2026-04-22', '2026-05-21'],
    })
    expect(semester.daysOff).toEqual(['2026-04-22', '2026-05-21'])
    expect(semester.term).toBe('')
  })
})

describe('fields of the planning features', () => {
  const load = (semester: object, more: object = {}) =>
    appDataSchema.parse({
      semesters: [{ id: 's', name: 'Winter 2026-2027', ...semester }],
      lastModified: '',
      ...more,
    })

  it('fills them in for data saved before they existed', () => {
    const data = load({ courses: [{ id: 'c', name: 'A', color: '' }] })
    expect(data.gradeGoal).toEqual({ target: null, priorPoints: 0, priorAverage: 0 })
    expect(data.semesters[0]?.studyPlan).toEqual({
      hoursByWeekday: [4, 4, 4, 4, 4, 4, 4],
      daysOff: [],
      finalsFrom: '',
      hours: {},
      sessions: [],
    })
    expect(data.semesters[0]?.courses[0]).toMatchObject({ gradeType: 'numeric', midterms: [] })
  })

  it('reads damaged values as unset instead of failing the profile', () => {
    const data = load(
      {
        studyPlan: {
          hoursByWeekday: [1, 2],
          daysOff: ['nope', '2027-02-01'],
          hours: { a: 'x' },
          sessions: [{ id: 'x', examId: 'a', date: 'nope', hours: 2 }],
        },
        courses: [
          { id: 'c', name: 'A', color: '', gradeType: 'new', midterms: [{ id: 'A', moed: 'Z' }] },
        ],
      },
      { gradeGoal: { target: 900, priorPoints: -1, priorAverage: 'x' } },
    )
    expect(data.gradeGoal).toEqual({ target: null, priorPoints: 0, priorAverage: 0 })
    expect(data.semesters[0]?.studyPlan).toEqual({
      hoursByWeekday: [4, 4, 4, 4, 4, 4, 4],
      daysOff: ['2027-02-01'],
      finalsFrom: '',
      hours: {},
      sessions: [],
    })
    expect(data.semesters[0]?.courses[0]).toMatchObject({
      gradeType: 'numeric',
      midterms: [{ id: 'A', moed: 'A', date: '' }],
    })
  })
})
