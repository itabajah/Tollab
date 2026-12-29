import { pluralsOf } from './plural'
import { quips } from './quips/en'

/**
 * The English texts, and with them the list of what every language needs: a text
 * that is missing in another one doesn't compile.
 *
 * Texts are whole sentences. `{name}` marks a part that is filled in on screen,
 * mostly something the user typed, which can be in any language.
 */

const plural = pluralsOf<'one'>('en')

const days = (n: number) => plural(n, { one: '1 day', other: '# days' })
const toWatch = (n: number) =>
  plural(n, { one: '1 recording to watch', other: '# recordings to watch' })

const SEASONS = { Winter: 'Winter', Spring: 'Spring', Summer: 'Summer' }

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const weekdayShort = (day: number) => WEEKDAYS[day]!.slice(0, 3)
const monthShort = (date: Date) => MONTHS[date.getMonth()]!.slice(0, 3)

export const en = {
  common: {
    /** Between the items of a list. */
    comma: ', ',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    confirm: 'Confirm',
    delete: 'Delete',
    edit: 'Edit',
    undo: 'Undo',
    done: 'Done',
    back: 'Back',
    name: 'Name',
    color: 'Color',
    date: 'Date',
    notes: 'Notes',
    today: 'Today',
    tomorrow: 'Tomorrow',
    moveUp: 'Move up',
    moveDown: 'Move down',
    addDay: 'Add day',
    settings: 'Settings',
    import: 'Import',
    enterName: 'Enter a name',
    timeOptional: 'Time, optional',
    linkTooLong: 'This link is too long to save',
    endBeforeStart: 'The end has to be after the start',
    askDelete: (name: string) => `Delete ${name}?`,
    deleted: (name: string) => `Deleted ${name}`,
    remove: (what: string) => `Remove ${what}`,
    showDone: (n: number) => `Show ${n} done`,
    hideDone: 'Hide done',
    toWatch,
    notifications: 'Notifications',
    dismiss: 'Dismiss notification',
  },

  dates: {
    weekday: (day: number) => WEEKDAYS[day]!,
    /** Heads a narrow column. */
    weekdayShort,
    /** "Sun 10:30", where `time` can also be a range. */
    weekdayTime: (day: number, time: string) => `${weekdayShort(day)} ${time}`,
    /** "Feb 1" */
    short: (date: Date) => `${monthShort(date)} ${date.getDate()}`,
    /** "8", after another date in the same month. */
    shortInMonth: (date: Date) => String(date.getDate()),
    /** "Sun 7 Feb" */
    day: (date: Date) => `${weekdayShort(date.getDay())} ${date.getDate()} ${monthShort(date)}`,
    /** "Sunday 7 February" */
    long: (date: Date) => `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`,
    range: (from: string, to: string) => `${from} to ${to}`,
    minutes: (n: number) => `${n} min`,
    hours: (n: number) => `${n} h`,
    hoursAndMinutes: (hours: number, minutes: number) => `${hours} h ${minutes} min`,
    days,
  },

  classTypes: {
    lecture: 'Lecture',
    tutorial: 'Tutorial',
    lab: 'Lab',
    seminar: 'Seminar',
    project: 'Project',
    other: 'Other',
  },

  seasons: SEASONS,
  semesterName: (season: keyof typeof SEASONS, years: string) => `${SEASONS[season]} ${years}`,

  exam: {
    midterm: 'Midterm',
    midtermMoed: (moed: 'B' | 'C') => `Midterm, Moed ${moed}`,
    moed: (moed: 'A' | 'B' | 'C') => `Moed ${moed}`,
    /** As a list of words, for a course: "Exam in 5 days". */
    inDays: (kind: 'exam' | 'midterm', n: number) => {
      const name = kind === 'midterm' ? 'Midterm' : 'Exam'
      return n === 0 ? `${name} today` : n === 1 ? `${name} tomorrow` : `${name} in ${n} days`
    },
    errors: {
      name: 'Exam name is required',
      nameTooLong: (max: number) => `Exam name is too long (max ${max} characters)`,
      labelTooLong: (max: number) => `Label is too long (max ${max} characters)`,
      date: 'A valid date (YYYY-MM-DD) is required',
    },
  },

  crash: {
    title: 'Something went wrong',
    text: 'Tollab hit an unexpected error. Your saved data is safe on this device — reloading the page usually fixes it.',
    reload: 'Reload Tollab',
  },

  saveError: {
    save: {
      title: 'Couldn’t save your changes',
      description: 'Your device storage may be full. Tollab will keep trying in the background.',
    },
    damaged: {
      title: 'Some saved data couldn’t be read',
      description: 'A copy was kept. You can download it in Settings, under Profile.',
    },
    newer: {
      title: 'Reload Tollab to keep saving',
      description:
        'This data was saved by a newer version of Tollab. Changes you make here won’t be saved until you reload.',
    },
  },

  menu: {
    main: 'Main',
    today: 'Today',
    week: 'Week',
    semester: 'Semester',
    exams: 'Exams',
    courses: 'Courses',
    statistics: 'Statistics',
    assistant: 'Assistant',
    import: 'Import',
    addHomework: 'Add homework',
    expand: 'Expand menu',
    minimize: 'Minimize menu',
    dark: 'Dark mode',
    light: 'Light mode',
    semesterViews: 'Semester views',
    weeks: 'Weeks',
    examRoadmap: 'Exam roadmap',
  },

  today: {
    /** At the top of Today: "Sunday 7 February, week 3". */
    dateAndWeek: (date: string, week: number) => `${date}, week ${week}`,
    week: (n: number) => `Week ${n}`,
    weekOf: (n: number, of: number) => `Week ${n} of ${of}`,
    class: 'Class',
    classUntil: (time: string) => `{type} until ${time}`,
    classAt: (time: string) => `{type} at ${time}`,
    timeLeft: (duration: string) => `${duration} left`,
    timeUntil: (duration: string) => `in ${duration}`,
    examToday: 'Exam today',
    nextExam: 'Next exam',
    daysLeft: (n: number) => `${n} days left`,
    /** Around a big number: "Next exam in 46 days". */
    nextExamIn: 'Next exam in',
    dayUnit: (n: number): string => (n === 1 ? 'day' : 'days'),
    classes: 'Classes',
    doneForToday: 'Done for today',
    noneToday: 'None today',
    noClassTimes: 'No class times yet',
    openCourse: 'Open a course to add them',
    classesStart: 'Classes start',
    notYet: 'Not yet',
    examPeriod: 'Exam period',
    noMoreExams: 'No more exams in your plan',
    thisSemester: 'This semester',
    finished: 'Finished',
    free: (duration: string) => `${duration} free`,
    thisWeek: 'This week',
    openWeek: 'Open week',
    classesToday: 'Classes today',
    afterIt: 'After it',
    laterToday: 'Later today',
    examsSoon: 'Exams soon',
    toDo: 'To do',
    noOpenHomework: 'No open homework.',
    showAll: (n: number) => `Show all ${n}`,
    doneHomework: 'Done homework',
    beforeExam: 'Before this exam',
    daysBetween: (n: number) => `${days(n)} between`,
    toWatch: 'To watch',
    recordings: (n: number) => plural(n, { one: '1 recording', other: '# recordings' }),
    /** Under a big number: "3 recordings". */
    recordingUnit: (n: number): string => (n === 1 ? 'recording' : 'recordings'),
    late: (n: number) => `${n} late`,
    dueByTomorrow: (n: number) => `${n} due by tomorrow`,
    open: (n: number) => `${n} open`,
  },

  week: {
    noClasses: 'No classes this week.',
    midterm: 'Midterm: {name}',
    exam: 'Exam: {name}',
    previous: 'Previous week',
    next: 'Next week',
    noCourses: 'No courses yet. {add}',
  },

  firstVisit: {
    title: 'Your whole semester from one file',
    text: 'Export your calendar in Cheesefork and open it here. Tollab fills in your courses, class times, rooms and exams, and shows them to you before anything is saved.',
    startEmpty: 'Start empty',
    saved: 'Everything is saved in this browser. {open}',
    openSaved: 'Open saved data',
    signInOrOpen: 'Sign in or open a backup',
  },

  course: {
    notFound: 'Course not found',
    notFoundText: 'It may be deleted, or part of another semester. {see}',
    seeCourses: 'See your courses',
    backToCourses: 'Back to courses',
    progress: 'Progress',
    inClassUntil: (time: string) => `In class until ${time}`,
    nextClass: {
      today: (time: string) => `Next class today ${time}`,
      tomorrow: (time: string) => `Next class tomorrow ${time}`,
      on: (weekday: string, time: string) => `Next class ${weekday} ${time}`,
    },

    classes: 'Classes',
    noClassTimes: 'No class times yet.',
    classDeleted: 'Class deleted',
    addClass: 'Add class',
    addRoom: 'Add room',
    enterTimes: 'Enter when it starts and ends',
    type: 'Type',
    day: 'Day',
    starts: 'Starts',
    ends: 'Ends',
    whatItIs: 'What it is',
    room: 'Room',
    taughtBy: 'Taught by',

    details: 'Details',
    fields: {
      name: { label: 'Name', empty: 'Add name' },
      lecturer: { label: 'Lecturer', empty: 'Add lecturer' },
      points: { label: 'Points', empty: 'Add points' },
      grade: { label: 'Final grade', empty: 'Add grade' },
      number: { label: 'Course number', empty: 'Add number' },
      faculty: { label: 'Faculty', empty: 'Add faculty' },
      location: { label: 'Usual room', empty: 'Add room' },
      notes: { label: 'Notes', empty: 'Write a note' },
      syllabus: { label: 'Syllabus', empty: 'Add syllabus' },
    },
    needsName: 'A course needs a name',
    enterNumber: 'Enter a number, such as 5 or 3.5',
    enterGrade: 'Enter a grade from 0 to 100',
    inAverage: 'In the average',
    gradeTypes: {
      numeric: 'Yes',
      passFail: 'No, pass or fail',
      excluded: 'No, leave it out',
    },
    delete: 'Delete course',
    deleteText: 'Its homework, exams, grade and recordings are deleted too.',

    exams: 'Exams',
    noExams: 'No exam dates yet.',
    addExam: 'Add exam',
    addMidterm: 'Add midterm',
    addDate: 'Add date',
    moedDate: (moed: 'A' | 'B') => `Moed ${moed} date`,
    moedDeleted: (moed: 'A' | 'B') => `Moed ${moed} deleted`,
    midtermDate: 'Midterm date',
    midtermDeleted: 'Midterm deleted',
    moed: 'Moed',
    noteOptional: 'Note, optional',
    pickDate: 'Pick a date',
    startsOptional: 'Starts, optional',
    endsOptional: 'Ends, optional',
  },

  homework: {
    title: 'Homework',
    open: (n: number) => `${n} open`,
    allDone: 'All done',
    options: 'Homework options',
    order: 'Order',
    sorts: {
      date_asc: 'Nearest date first',
      date_desc: 'Farthest date first',
      incomplete_first: 'Not done first',
      completed_first: 'Done first',
      name_asc: 'Title',
      manual: 'My own order',
    },
    none: 'No homework yet.',
    add: 'Add homework',
    ticked: (name: string) => `Done: ${name}`,

    due: {
      done: 'Done',
      noDate: 'No date',
      daysLate: (n: number) => plural(n, { one: '1 day late', other: '# days late' }),
      lateSince: (time: string) => `Late since ${time}`,
    },

    fromMoodle: 'Homework from Moodle',
    needsCourse: 'Homework belongs to a course. Add the course first.',
    addCourse: 'Add a course',
    inAWeek: 'In a week',
    writeTitle: 'Write what the homework is',
    pickCourse: 'Pick the course',
    linkTooLong: 'This link is too long',
    added: (name: string) => `Added ${name}`,
    typeIt: "Type it the way you'd text it",
    /** Shows that course, day and time can stand in one line. */
    example: 'גיליון 9 חדו"א יום ראשון 23:59',
    nothingWritten: 'Nothing written yet',
    whichCourse: 'Which course?',
    noCourse: 'No course yet',
    dueOn: (date: string) => `Due ${date}`,
    noDueDate: 'No due date',
    course: 'Course',
    dueLabel: 'Due',
    link: 'Link',
    addNotes: 'Add notes or a link',
    importFromMoodle: 'Import from Moodle',

    titleField: 'Title',
    dueDate: 'Due date',
    links: 'Links',
    aLink: 'link',
    pasteLink: 'Paste a link',
    addLink: 'Add link',
    /** What a link without a name is called. */
    linkNumber: (n: number) => `Link ${n}`,
  },

  recordings: {
    title: 'Recordings',
    /** The two groups every course has. */
    tabs: { lectures: 'Lectures', tutorials: 'Tutorials' },
    /** Names for recordings that came without one. */
    lecture: (n: number) => `Lecture ${n}`,
    tutorial: (n: number) => `Tutorial ${n}`,
    video: (n: number) => `Video ${n}`,
    recording: (n: number) => `Recording ${n}`,
    toWatch: (n: number) => `${n} to watch`,
    options: 'Recording options',
    order: 'Order',
    sorts: {
      default: 'By number',
      name_asc: 'Name, A to Z',
      name_desc: 'Name, Z to A',
      unwatched_first: 'Not watched first',
      watched_first: 'Watched first',
      manual: 'My own order',
    },
    importList: 'Import a playlist or folder',
    addGroupTitle: 'Add a group',
    addGroup: 'Add group',
    renameGroup: 'Rename group',
    nameTooLong: (max: number) => `Use up to ${max} characters`,
    rename: (group: string) => `Rename ${group}`,
    askRemoveAll: 'Delete all these recordings?',
    removeAllText: (group: string, n: number) =>
      n === 1 ? `${group} has one recording.` : `${group} has ${n} recordings.`,
    removeAll: (group: string) => `Remove all of ${group}`,
    removedAll: (group: string) => `Removed all of ${group}`,
    delete: (group: string) => `Delete ${group}`,
    groups: 'Recording groups',
    none: 'No recordings here yet.',
    allWatched: 'You watched them all.',
    hideWatched: 'Hide watched',
    showWatched: (n: number) => `Show ${n} watched`,
    add: 'Add recording',
    videoLink: 'Video link',
    slidesLink: 'Slides link',
    linkHint: 'From YouTube, Panopto or anywhere else',
    untitled: 'Untitled recording',
    aRecording: 'recording',
    watchedToast: (name: string) => `Watched: ${name}`,
    isWatched: (name: string) => `${name} watched`,
    editNamed: (name: string) => `Edit ${name}`,
    closeNamed: (name: string) => `Close ${name}`,
    watchNamed: (name: string) => `Watch ${name}`,
    slides: 'Slides',
    watch: 'Watch',
    openInTab: 'Open video in a new tab',
    preview: 'Video preview',
    trouble: 'Trouble loading? Open in a new tab',

    bulk: {
      title: 'Bulk import recordings',
      addSelected: 'Add selected recordings',
      addTo: (n: number, group: string) => `Add ${n > 0 ? n : ''} to ${group}`,
      added: (n: number, group: string) =>
        `${plural(n, { one: 'Added 1 recording', other: 'Added # recordings' })} to ${group}`,
      source: 'Source',
      sourceLabel: 'Recording source',
      playlist: 'YouTube playlist',
      playlistHint: 'Paste the full playlist URL (must contain list=…).',
      fetch: 'Fetch list',
      pasteFirst: 'Paste a link first.',
      failed: 'Could not fetch that link. Try again.',
      notTheList:
        "That doesn't look like the copied list. Re-run the snippet and paste its output.",
      panopto:
        'Panopto needs you signed in, so grab the list from your own browser — no link works here.',
      step1: 'Open your Panopto folder, sign in, and scroll down so every video loads.',
      step2: 'Press {f12} → {console}, paste this, and press {enter}:',
      step3: 'Come back here and paste the copied result:',
      copy: 'Copy',
      copied: 'Copied',
      data: 'Panopto data',
      pasteHere: 'Paste the copied list (Ctrl+V)…',
      nothingFound: 'Nothing found.',
      selectAll: 'Select all',
      selected: (n: number, of: number) => `${n} of ${of} selected`,
      originalTitles: 'Use original titles',
      truncated: (n: number) =>
        `This playlist is longer. YouTube only handed over the first ${n} videos, so add the later ones by their own links.`,
      willAppear: 'Fetched videos will appear here to pick from before adding.',
      notYouTube: 'That does not look like a YouTube playlist link.',
      noVideos: 'No videos found in that playlist.',
      notPanopto: 'That does not look like a Panopto link.',
      noRecordings:
        "No recordings found. Panopto only lists a folder's videos when it's publicly viewable — folders that require signing in can't be imported by link.",
    },
  },

  /** Homework that counts toward the final grade. */
  magen: {
    title: 'Homework grade',
    help: 'How many you have to hand in, and what they are worth, is in the syllabus or on the course’s Moodle.',
    add: 'Add homework rules',
    addAnother: 'Add another kind',
    /** The words Technion courses use, also in English. */
    rules: { magen: 'Magen', takef: 'Takef' },
    doneOf: (done: number, required: number) => `${done} of ${required} handed in`,
    done: (done: number) => `${done} handed in`,
    needed: (n: number) => `${n} more to hand in`,
    enough: 'You handed in enough',
    canSkip: (n: number) => (n === 0 ? 'none can be skipped' : `${n} can be skipped`),
    worth: (percent: number) => `${percent}% of the final grade`,
    markSoFar: (mark: string, marks: number) =>
      `Mark so far ${mark}, ${plural(marks, { one: 'from 1 mark', other: 'from # marks' })}`,
    points: (points: string, of: number) => `${points} of ${of} points of the final grade so far`,
    addRules: 'Add how many you have to hand in',

    minExam: 'Exam grade needed',
    addMinExam: 'Add, if there is one',
    minExamHint:
      'Homework counts only from this exam grade up. Leave empty if there is no such rule.',
    enterMinExam: 'Enter a grade from 0 to 100',

    name: 'Kind of homework',
    nameExample: 'Such as Webwork',
    enterName: 'Write what kind it is',
    total: 'How many are given',
    required: 'How many are required',
    weight: '% of final grade',
    enterCount: 'Enter whole numbers from 0 to 100',
    tooMany: 'More are required than given',
    enterWeight: 'Enter a percentage from 0 to 100',
    rule: 'How it counts',
    ruleChoices: {
      magen: 'Magen, only if it raises your grade',
      takef: 'Takef, always',
      unknown: 'Not sure yet',
    },
    elsewhere: 'Already handed in, not in Tollab',
    which: 'Which homework is it?',
    deleted: (name: string) => `${name} deleted, the homework stays`,

    group: 'Counts as',
    noGroup: 'Not counted',
    mark: 'Mark',
    enterMark: 'Enter a mark from 0 to 200',
  },

  statistics: {
    empty:
      'Your statistics build up here once you add homework, recordings, grades or study hours.',
    of: (done: string, total: string) => `${done} of ${total}`,
    belowTarget: (gap: string, target: number) => `${gap} below your target of ${target}`,
    targetMet: (target: number) => `Your target of ${target} is met so far`,
    bySemester: 'By semester',
    pulls: 'What moves your average',
    pullsHelp: 'How much higher or lower your average is because of each course.',
    ahead: 'The weeks ahead',
    aheadHelp: 'Homework still to hand in, and exams.',
    thisWeek: 'This week',
    toHandIn: (n: number) => `${n} to hand in`,
    exams: (n: number) => plural(n, { one: '1 exam', other: '# exams' }),
    free: 'Nothing',
    busiest: 'busiest',
    study: 'Study hours for exams',
  },

  courses: {
    title: 'Courses',
    changeOrder: 'Change order',
    moveUp: (name: string) => `Move ${name} up`,
    moveDown: (name: string) => `Move ${name} down`,
    add: 'Add a course',
    late: (n: number) => `${n} late`,
    toDo: (n: number) => `${n} to do`,
    toWatch: (n: number) => `${n} to watch`,
    nothingOpen: 'Nothing open',
    noCourses: 'No courses yet',
    noCoursesText:
      'Import your schedule from Cheesefork to get classes, rooms and exams at once, or add courses one by one.',
    importCheesefork: 'Import from Cheesefork',

    hints: {
      loading: 'Loading the Technion’s course list…',
      ready: 'Type part of the name, or the course number, to find it in the Technion catalog',
      missing:
        'The Technion’s course list isn’t available for this semester. You can add it by hand.',
    },
    enterName: 'Enter the name of the course',
    name: 'Course name',
    fromCatalog: 'From the Technion catalog',
    numberOptional: 'Course number, optional',
    addCourse: 'Add course',
    updateCourse: 'Update course',
    added: (name: string) => `${name} added`,
    updated: (name: string) => `${name} updated`,
    points: (points: string) => `${points} points`,
    someStudents:
      'The catalog lists an exam date that is only for some students. Check that it is yours.',
    noClassTimes: 'The catalog has no class times for it yet. You can add them on its page.',
    yourGroup: 'Your group',
    group: (group: string) => `Group ${group}`,
    dontKnow: 'I don’t know yet',
    alreadyHere:
      'This course is already in your semester. Its imported classes change to this group’s.',
  },

  exams: {
    title: 'Exams',
    roadmap: 'Exam roadmap',
    filters: { all: 'All', A: 'Moed A', B: 'Moed B', midterm: 'Midterms' },
    next: 'Next: {name}, {when}',
    allBehind: 'All of them are behind you.',
    behind: 'Exams behind you',
    doneOf: (n: number, of: number) => `${n} of ${of} done`,
    which: 'Which exams',
    none: 'No exam dates yet. Add them on a course page, or here for any other exam.',
    allLeftOut: 'You left all of these out of your plan. Put one back below.',
    leftOut: (name: string) => `${name} left out of your plan`,
    addAnother: 'Add another exam',
    notInPlan: 'Not in your plan',
    putAllBack: 'Put all back',
    putBack: 'Put back',
    putNamedBack: (name: string) => `Put ${name} back`,
    leaveOut: 'Leave out of my plan',
    options: (name: string) => `Options for ${name}`,
    sameDay: (n: number) => `${n} exams on one day`,
    clash: (n: number) => `${n} exams on one day, at the same time`,
    untilNext: 'until the next exam',
    yesterday: 'Yesterday',
    inDays: (n: number) => `In ${n} days`,
    daysAgo: (n: number) => `${n} days ago`,
    studied: (done: string, all: string) => `${done} of ${all} studied`,

    updated: 'Exam updated',
    added: 'Exam added',
    edit: 'Edit exam',
    add: 'Add an exam',
    label: 'Label',
    labelHint: 'Optional, such as Quiz',
  },

  study: {
    plan: 'Study plan',
    toGo: (hours: string) => `${hours} to go`,
    intro:
      'Say how many hours each exam needs. Tollab spreads them over the days before it, and moves what you miss.',
    perDay: (hours: string) => `${hours} a day`,
    perDayRange: (from: string, to: string) => `${from} to ${to} a day`,
    time: 'Time to study',
    /** `hours` is the amount as a text, `n` as a number. */
    shortfall: (hours: string, n: number) =>
      `${hours} ${n === 1 ? 'doesn’t' : 'don’t'} fit before {exam}.`,
    shortfallHelp: 'Add study time, start earlier, or lower the hours.',
    none: 'No study sessions planned yet.',
    showLess: 'Show less',
    showAll: (n: number) => `Show all ${n} days`,
    studied: (hours: string) => `${hours} studied`,
    hoursFor: (exam: string) => `Hours for ${exam}`,
    hoursUnit: 'h',
    enterHours: 'Enter hours from 0 to 24',
    hoursPerDay: 'Hours on each day',
    hoursOn: (weekday: string) => `Hours on ${weekday}`,
    startFinals: 'Start studying for final exams',
    startFinalsHint: 'Midterms and other exams during classes are planned from today',
    daysOff: 'Days without studying',

    today: 'Study today',
    planned: (hours: string) => `${hours} planned`,
    studiedFor: (exam: string) => `Studied for ${exam}`,
    startFor: (exam: string) => `Start studying for ${exam}`,
    start: 'Start',
    studyingFor: 'Studying for {exam}',
    anExam: 'an exam',
    left: 'left',
    leftPaused: 'left, paused',
    pause: 'Pause',
    resume: 'Resume',
    stopEarly: 'Stop early',
    sessionDone: 'Study session done',
    saved: (hours: string) => `${hours} of study saved`,
  },

  grades: {
    title: 'Grades',
    points: (n: number) => plural(n, { one: '1 point', other: '# points' }),
    average: 'Average',
    noGrades: 'No grades yet',
    averageFrom: (average: string, points: string) => `${average}, from ${points}`,
    target: 'Target average',
    setTarget: 'Set a target',
    earlier: 'Earlier semesters',
    addAverage: 'Add average',
    withoutPoints: (n: number) =>
      plural(n, {
        one: '1 course has no points yet, so it is left out.',
        other: '# courses have no points yet, so they are left out.',
      }),
    possible: (target: number, needed: number, points: string) =>
      `To reach ${target} you need ${needed} on average in the courses without a grade (${points}).`,
    reached: (target: number) => `You reach ${target} whatever the open grades turn out to be.`,
    impossible: (target: number) =>
      `${target} is out of reach with the courses in Tollab, even with 100 in every open one.`,
    empty: 'Add courses with points to see what you need.',
    enterTarget: 'Enter a number from 0 to 100',
    targetHint: 'Leave empty for no target',
    enterAverage: 'Enter an average from 0 to 100',
    enterPoints: 'Enter how many points it covers',
    earlierHelp: 'For semesters that aren’t in Tollab. Both numbers are on your grade sheet.',
    pointsLabel: 'Points',
  },

  import: {
    title: 'Import',
    intro: 'You always see what was found, and choose what to keep, before anything is saved.',
    backToCourses: 'Courses',
    cheesefork: { title: 'Cheesefork', gives: 'Courses, class times, rooms and exams' },
    catalog: { title: 'Technion catalog', gives: 'Exam dates and course details' },
    moodle: { title: 'Moodle', gives: 'Homework and its due dates' },
    later:
      'Once your courses are in, you can add homework from Moodle and check for new exam dates here too.',

    fetchingCatalog: 'Fetching course data from the Technion catalog…',
    catalogFailed: 'Could not fetch course data.',
    catalogText:
      'Check again when the Technion publishes exam dates. It fills in missing points, lecturers, exams and semester dates, and shows exams that moved. You can also find a course there and add it with its classes.',
    lookForUpdates: 'Look for updates',
    findCourse: 'Find a course',

    readingFile: 'Reading the file…',
    fileFailed: 'Could not read this file.',
    cheeseforkText: 'Export your calendar in Cheesefork, then open the downloaded file here.',
    openCheesefork: 'Open Cheesefork file',
    haveLink: 'I have a link instead',
    cheeseforkFile: 'Cheesefork calendar file',
    linkFailed: 'Could not fetch the schedule. Check the link, or open the file instead.',
    pasteFirst: 'Paste a Cheesefork calendar link first.',
    fetchingSemesters: 'Fetching semesters and course details…',
    fetchingSchedule: 'Fetching schedule and course details…',
    link: 'Cheesefork calendar link',
    linkHint: 'Cheesefork gives a link when you are signed in there.',
    several: 'Import several semesters',
    severalHint: 'The link of any one semester is enough. The others are found from it.',
    from: 'From',
    to: 'To',
    startSeason: 'Start season',
    startYear: 'Start year',
    endSeason: 'End season',
    endYear: 'End year',
    importThese: 'Import these semesters',
    importFromLink: 'Import from link',

    progress: 'Import progress',
    working: 'Working',
    progressOf: (current: string, done: number, total: number) => `${current}, ${done} of ${total}`,

    noCourses: 'No courses found.',
    profileGone: 'Nothing was imported: the profile it was for is no longer available.',
    goBackTo: (profile: string) => `Go back to the profile ${profile} to finish the import.`,
    semesterDates: (semester: string) => `${semester}: semester dates`,
    courseCounts: (semester: string, added: number, changed: number) =>
      `${semester}: ${added} new and ${changed} changed courses`,
    imported: (list: string) => `Imported ${list}.`,
    upToDate: 'Everything was up to date.',
    skipped: (list: string) => `Skipped: ${list}.`,
    finished: 'Import finished',
    cancelled: 'Import cancelled. Nothing was changed.',
    importedSemester: 'Imported Semester',

    check: 'Check what was found',
    status: {
      new: 'New',
      updated: 'Changed',
      unchanged: 'No changes',
      skipped: 'Not imported',
    },
    into: 'Import into',
    newSemester: (name: string) => `${name} (new)`,
    newMark: '{name} (new)',
    classesRun: (from: string, to: string, off: number) =>
      `Classes run ${from} to ${to}, with ${days(off)} off.`,
    whichOne: 'Several courses fit this name. Which one is it?',
    dontKnow: 'I don’t know (leaves out its details)',
    class: 'Class',
    add: 'Add {class}',
    change: 'Change {class} (was {before})',
    remove: 'Remove {class}',
    exam: (moed: 'A' | 'B', date: string) => `Moed ${moed} exam: ${date}`,
    midterm: (moed: 'A' | 'B' | 'C', date: string) => `Midterm (Moed ${moed}): ${date}`,
    moveExam: (moed: 'A' | 'B', from: string, to: string) =>
      `Move the Moed ${moed} exam from ${from} to ${to}`,
    removeExam: (moed: 'A' | 'B', date: string) =>
      `Remove the Moed ${moed} exam on ${date}. The Technion lists none in this semester`,
    moveMidterm: (moed: 'A' | 'B' | 'C', from: string, to: string) =>
      `Move the midterm (Moed ${moed}) from ${from} to ${to}`,
    removeClass: (time: string) => `Remove ${time}, which is not in this schedule`,
    removeNamedClass: (time: string) => `Remove ${time} ({label}), which is not in this schedule`,

    errors: {
      notCalendar: 'This is not a calendar file.',
      notMoodle: 'This calendar file is not from Moodle.',
      isMoodle:
        'This file is from Moodle and holds homework, not a schedule. Open it with the Moodle import.',
      notIcs: 'The link has to end in .ics.',
      startAfterEnd: 'The start semester is after the end semester.',
    },
  },

  moodle: {
    needsCourses:
      'Homework belongs to a course. Add your courses first, then open your Moodle calendar here.',
    howTo:
      'In Moodle, open Calendar, choose Export calendar, pick all events and the longest time range, and press Export. Then open the downloaded file here. You see what is in it before anything is saved. Moodle leaves out older homework, and you can repeat this whenever Moodle has something new.',
    open: 'Open Moodle file',
    file: 'Moodle calendar file',
    noDeadlines: 'There are no deadlines in this file. Nothing was changed.',
    added: (n: number) =>
      plural(n, { one: 'added 1 piece of homework', other: 'added # pieces of homework' }),
    moved: (n: number) => plural(n, { one: 'moved 1 due date', other: 'moved # due dates' }),
    summary: (parts: string) => `From Moodle: ${parts}`,
    nothing: 'No homework was added or moved',

    title: 'Homework from Moodle',
    pick: 'Pick what goes into {semester}. Homework you already have keeps its ticks, notes and changes.',
    noDate: 'no date',
    movedFrom: (from: string, to: string) => `Moodle moved it from ${from} to ${to}`,
    movedOwn: (from: string, to: string) =>
      `Moodle moved it from ${from} to ${to}. You had set your own date; tick to replace it`,
    due: (due: string) => `Due ${due}`,
    dueTyped: (due: string, other: string) =>
      `Due ${due}. You already have “{title}”, due ${other}; tick to add this too`,
    dueLeftOut: (due: string) => `Due ${due}. Deleted or left out before`,
    duePast: (due: string) => `Due ${due}. Already past`,
    dueDoubtful: (due: string) => `Due ${due}. May not be homework`,
    addAndMove: (added: number, moved: number) => `Add ${added} and move ${moved}`,
    addN: (n: number) => `Add ${n}`,
    moveN: (n: number) => `Move ${n}`,
    otherEvents: 'Other events',
    wrongCourse: 'Wrong course?',
    courseFor: (category: string) => `Course for ${category} in Moodle`,
    courseForRest: 'Course for events without one',
    leaveOut: 'Leave out',
    showOther: (n: number) =>
      plural(n, { one: 'Show 1 other event', other: 'Show # other events' }),
    same: (n: number) =>
      plural(n, {
        one: '1 is already in Tollab, with nothing to change.',
        other: '# are already in Tollab, with nothing to change.',
      }),
    openings: (n: number) => plural(n, { one: '1 opening time', other: '# opening times' }),
    meetings: (n: number) => `${n} repeating meetings`,
    and: (a: string, b: string) => `${a} and ${b}`,
    notListed: (what: string) => `Not listed: ${what}.`,
  },

  semester: {
    title: 'Semester',
    noDates: "Tollab doesn't know when classes start and end. {add}",
    addDates: 'Add the dates',
    empty: 'Homework and exams with a date show up here, week by week for every course.',
    now: 'now',
    other: 'Other',
    states: { done: 'done', open: 'open', late: 'late' },
    exam: (name: string) => `Exam: ${name}`,
    legend: { done: 'Homework done', open: 'Open', late: 'Late' },

    export: 'Export to calendar',
    exportWhat: 'What to put in the calendar',
    exportChoices: {
      classes: 'Classes, every week',
      exams: 'Exams',
      midterms: 'Midterms',
      homework: 'Open homework',
    },
    exportSaved: 'Calendar file saved',
    exportNoDates: 'Classes are left out until Tollab knows when they start and end. {add}',
    exportPhone: 'Open the saved file with the calendar app on your phone to add everything in it.',
    exportGoogle:
      'For Google Calendar, use a computer: on calendar.google.com open Settings, then Import & export. The events then show on your phone too.',
    exportLater:
      'Later changes in Tollab don’t reach your calendar by themselves. If you pick a separate calendar for the file, you can empty it and import a new one.',
    exportSave: 'Save calendar file',
  },

  semesters: {
    menuLabel: 'Semester: ',
    editNameDates: 'Edit name and dates',
    addASemester: 'Add a semester',
    nameRequired: 'Semester name is required',
    nameTooLong: 'Semester name is too long',
    nameExists: 'A semester with this name already exists',
    added: (name: string) => `Added ${name}`,
    name: 'Semester name',
    custom: 'Custom…',
    customName: 'Custom name',
    customExample: 'e.g. Exchange Semester',
    add: 'Add semester',

    edit: 'Edit semester',
    nameTaken: 'Another semester has this name',
    beforeFirstDay: 'This is before the first day',
    saved: 'Semester saved',
    firstDay: 'First day of classes',
    lastDay: 'Last day of classes',
    daysOff: 'Days without classes',
    daysOffHint: 'Holidays and other days off',
    gone: 'This semester was deleted in another place, so its window closed.',
    deleteText: 'Its courses are deleted too, with their homework, exams, grades and recordings.',
    delete: 'Delete semester',
  },

  settings: {
    sections: 'Settings sections',
    tabs: { profile: 'Profile', appearance: 'Appearance', week: 'Week' },

    language: 'Language',
    languageHint: 'Your courses and homework stay the way you wrote them.',
    languageFailed: 'Couldn’t load this language. Check your connection and try again.',
    style: 'Style',
    styles: {
      classic: 'Classic',
      petrol: 'Petrol',
      pomegranate: 'Pomegranate',
      tiles: 'Tiles',
      ink: 'Blue ink',
      lilac: 'Lilac',
    },
    styleHint: 'Each device keeps its own style.',
    theme: 'Light or dark',
    themes: { device: 'Same as device', light: 'Light', dark: 'Dark' },
    courseColors: 'Course colors',
    colorThemes: { colorful: 'Different colors', single: 'Similar colors', mono: 'Gray' },
    mainColor: 'Main color',
    yourColor: 'Your color',
    colors: {
      red: 'Red',
      orange: 'Orange',
      yellow: 'Yellow',
      lime: 'Lime',
      green: 'Green',
      mint: 'Mint',
      teal: 'Teal',
      blue: 'Blue',
      indigo: 'Indigo',
      violet: 'Violet',
      purple: 'Purple',
      pink: 'Pink',
    },
    recolored: 'Every course in all semesters has a new color.',
    recolorHint: 'Changing these gives every course in all semesters a new color.',

    weekNeedsSemester: 'Add a semester first to set up its week.',
    weekIn: 'What the Week screen shows in {semester}.',
    dayStarts: 'Day starts at',
    dayEnds: 'Day ends at',
    days: 'Days',
    weekHint: 'A week with a class outside these hours or days still shows it.',
  },

  profile: {
    /** The profile every browser starts with. */
    default: 'Default Profile',
    title: 'Profiles',
    active: 'Active profile',
    rename: 'Rename',
    renameProfile: 'Rename profile',
    renamed: 'Profile renamed',
    add: 'Add',
    addProfile: 'Add profile',
    new: 'New profile',
    name: 'Profile name',
    create: 'Create',
    created: (name: string) => `Created profile ${name}`,
    nameRequired: 'Profile name is required',
    nameTooLong: 'Profile name is too long',
    nameTaken: 'A profile with this name already exists',
    cloudSync: 'Cloud sync',
    errorReports:
      'If saving or syncing breaks while you are signed in, Tollab sends its maintainer an error code and your account’s ID. Never your courses, grades or homework.',
    backup: 'Backup',

    deleteSection: 'Delete profile',
    deleteThis: 'Delete this profile',
    deleteTitle: 'Delete this profile?',
    deleted: 'Profile deleted',
    holds: (semesters: number, courses: number) =>
      `{name} holds ${plural(semesters, { one: '1 semester', other: '# semesters' })} and ${plural(courses, { one: '1 course', other: '# courses' })}. Deleting it can’t be undone.`,
    deletedElsewhere: 'It is also deleted from your other devices.',
    isLast: 'It is your only profile, so you will start again with an empty one.',
    backedUp: 'The backup is in your downloads. “Open a backup” brings the profile back.',
    wantCopy: 'You may want a copy first, in case you need it later.',
    saveAgain: 'Save it again',
    saveBackup: 'Save a backup',
  },

  backup: {
    restored: (names: string) => `Restored ${names}.`,
    nothingToRestore: 'Nothing to restore.',
    alreadyHere: (names: string) => `Already here: ${names}.`,
    unreadable: (n: number) =>
      plural(n, {
        one: '1 profile in this file can’t be read.',
        other: '# profiles in this file can’t be read.',
      }),
    leftOut: (names: string) => `Left out, can’t be read: ${names}.`,
    nothing: 'There is nothing to back up.',
    saved: (n: number) =>
      plural(n, {
        one: 'Saved 1 profile to a file in your downloads.',
        other: 'Saved # profiles to a file in your downloads.',
      }),
    savedOne: (name: string) => `Saved ${name} to a file in your downloads.`,
    notSaved: 'Nothing was restored, because it could not be saved.',
    text: 'Keep a copy of your data in a file, or move it to another browser. Opening a backup adds its profiles and never replaces what you have here.',
    everything: 'Back up everything',
    onlyThis: 'Back up only this profile',
    open: 'Open a backup',
    downloadUnreadable: 'Download unreadable data',
    file: 'Backup file',
    errors: {
      damaged: 'This file is damaged and can’t be read.',
      notBackup: 'This is not a Tollab backup.',
      newer: 'This file is from a newer version of Tollab. Reload the page and retry.',
    },
  },

  sync: {
    status: {
      unavailable: 'Cloud sync unavailable',
      idle: 'Not connected',
      connecting: 'Connecting…',
      syncing: 'Syncing…',
      synced: 'Synced',
      offline: 'Offline',
      error: 'Sync error',
      outdated: 'Sync paused',
      unreadable: 'Sync paused',
    },
    outdatedHelp:
      'Your cloud data was saved by a newer version of Tollab. Reload this page to continue syncing.',
    unreadableHelp:
      'Your cloud data can’t be read, so Tollab won’t overwrite it. Changes are still saved on this device.',
    unavailable: 'Cloud sync is unavailable in this build. Your data is saved locally.',
    noGoogle: 'Couldn’t reach Google — check your connection and try again.',
    popupBlocked:
      'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
    replaceTitle: 'Replace the cloud data?',
    replaceQuestion: 'Replace the unreadable cloud copy with the data on this device?',
    replaceText:
      'Your other devices will sync with it. The old cloud copy can be downloaded under Backup.',
    replace: 'Replace',
    replaceFailed: 'Couldn’t replace the cloud copy. Nothing was changed.',
    replaceCopy: 'Replace cloud copy with this device’s data',
    disconnected: 'Disconnected. Your data is still on this device.',
    signOutFailed: 'Couldn’t sign out — check your connection and try again.',
    notSynced: 'Nothing was removed: not everything is in the cloud yet.',
    notSyncedHelp: 'You are still connected. Check your connection and try again.',
    timing: 'Nothing was removed: a study session is still being timed.',
    timingHelp: 'Finish or stop it on the Today screen first.',
    removed: 'Disconnected, and removed from this device',
    changedJustNow: 'Disconnected, but your data changed just now, so it was not removed.',
    removeFailed: 'Couldn’t sign out. Nothing was removed. Check your connection and try again.',
    accounts:
      'Each account has its own data. The previous account’s data is kept on this device and comes back when you sign in with that account.',
    disconnect: 'Disconnect',
    signIn: 'Sign in with Google',
    keepTitle: 'Keep a copy on this device?',
    keepShared:
      'If other people use this device, remove your data from it. Otherwise they can see your data, and what they change goes into your account the next time you connect.',
    keepCloud: 'Your data stays in the cloud and comes back when you sign in again.',
    keepUnreadable:
      'This device also has data Tollab couldn’t read. It is not in the cloud, and removing deletes it for good. To keep it, first choose “Download unreadable data” in Settings.',
    removeIt: 'Remove it',
    keepCopy: 'Keep a copy',
  },

  assistant: {
    sees: 'Sees your courses, recordings, homework, exams and study plan. Not your grades.',
    introTitle: 'Tell it what changed, and it organizes the rest',
    intro:
      'Ask about your semester, or say what is new. It adds homework, exam dates and courses, updates your study plan and looks up courses in the Technion catalog. You can also give it a syllabus as a PDF or a photo, or the calendar file from Moodle. Every change can be undone until you close Tollab.',
    daily: 'Once a day, when you open Tollab, it looks at the week ahead and suggests changes.',
    turnOn: 'Agree and turn on',
    decline: 'Not now',
    /** Before the first use. The names of the companies come from `assistantCompanies.ts`. */
    privacy: {
      title: 'What is sent, and to whom',
      before: 'Nothing is sent before you agree.',
      sent: 'What is sent',
      semester:
        'Your courses, classes, recordings (their names and which ones you watched), homework and how it counts, exams and study plan',
      chat: 'Everything you write in the chat',
      files:
        'The PDFs and photos you add, with everything in them. A calendar file from Moodle is read only on this device; the homework you add from it is then part of your semester.',
      account:
        'The code of your Tollab account, which is not your name. It only goes to Tollab’s assistant server, to count your messages.',
      notSent: 'What is not sent',
      kept: 'Your name, email, grades, notes and links in Tollab. But if you write them in the chat, or they are in a file you add, they are sent like everything else.',
      who: 'Who gets it',
      /** The server in `workers/assistant/`. */
      gate: (host: string, company: string) =>
        `Tollab’s assistant server passes your messages, files and semester on to ${company}. One of Tollab’s developers runs it, at ${host}, and could technically see what passes through. It keeps only how many messages you sent that day, and it can’t open what you saved in Tollab.`,
      host: (company: string) => `${company} runs the assistant and keeps a copy of the chats.`,
      model: (company: string) =>
        `${company} makes the AI model that reads them and writes the answers.`,
      policy: (company: string) => `Privacy policy of ${company}`,
      deleting:
        'Tollab itself keeps the chat only on this device. Clearing it, or turning the assistant off, deletes it here but not at these companies.',
      connect:
        'The assistant answers only students who are connected with Google, so you will be asked to connect. Your semesters are then also saved in the cloud.',
    },
    turnOff: 'Turn off the assistant',
    options: 'Assistant options',
    clear: 'Clear chat',
    chat: 'Chat with the assistant',
    you: 'You',
    placeholder: 'Ask, or say what’s new',
    send: 'Send',
    addFile: 'Add a PDF, a photo or a Moodle calendar',
    dropHere: 'Drop the file here',
    oneFile: 'Only the first file was added. Add one at a time.',
    thinking: 'Thinking…',
    readingFile: 'Reading the file…',
    looking: 'Looking in the course catalog…',
    urgent: 'What’s most urgent today?',
    plan: 'Plan my week',
    dailyTitle: 'For the week ahead',
    suggestions: 'The assistant has suggestions for your week',
    accept: 'Accept',
    acceptAll: (n: number) => `Accept all ${n}`,
    skip: 'Skip',
    /** On a card, under the new date: what it replaces. */
    insteadOf: 'Instead of {before}',
    keep: 'Keep it',
    undone: 'Undone',
    skipped: 'Skipped',
    impossible: 'No longer possible',
    /** Titles of the cards: what was done, and what would be. */
    did: {
      added: 'Homework added',
      edited: 'Homework updated',
      finished: 'Marked as done',
      reopened: 'Marked as not done',
      deleted: 'Homework deleted',
      examDate: 'Exam date saved',
      dayOff: 'Day without studying',
      dayOn: 'Study day again',
      hours: 'Study hours updated',
      rules: 'Homework rules saved',
      minExam: 'Minimum exam grade saved',
      classTime: 'Class time changed',
      watched: 'Marked as watched',
      unwatched: 'Marked as not watched',
      course: 'Course added',
    },
    would: {
      added: 'Add homework',
      edited: 'Update homework',
      finished: 'Mark as done',
      reopened: 'Mark as not done',
      deleted: 'Delete this homework?',
      examDate: 'Save exam date',
      dayOff: 'Take a day off from studying',
      dayOn: 'Study on this day again',
      hours: 'Update study hours',
      rules: 'Save homework rules',
      minExam: 'Save the minimum exam grade',
      classTime: 'Change the class time',
      watched: 'Mark as watched',
      unwatched: 'Mark as not watched',
      course: 'Add the course',
    },
    /** On the card of a new course, when its group isn't known. */
    noClasses: 'Without class times. You can add them on the course page.',
    ask: 'Ask the assistant',
    syllabus: 'Add a syllabus',
    acceptSure: (n: number) => `Accept the ${n} without a warning`,
    undoAll: (n: number) => `Undo all ${n}`,
    /** From the homework rules of a course. Either number can be unknown. */
    handIn: (required: number | null, total: number | null) =>
      required === null
        ? total === null
          ? ''
          : `${total} in the semester`
        : total === null
          ? `Hand in at least ${required}`
          : `Hand in ${required} of ${total}`,
    /** Why a date looks wrong. */
    doubts: {
      weekday: 'The day of the week doesn’t match this date',
      past: 'This date has passed',
      outside: 'This date is outside the semester',
      saturday: 'This is a Saturday',
      inClasses: 'Classes are still on at this date',
      order: 'Moed B should come after Moed A',
    },
    more: (hours: string) => `${hours} more`,
    less: (hours: string) => `${hours} less`,
    missing: (hours: string) => `Not enough time before the exams: ${hours} missing`,
    partial: 'Some of the changes couldn’t be made.',
    cut: 'Only the first 5 pages were read.',
    retry: 'Try again',
    tryAfter: (time: string) => `Try again after ${time}.`,
    left: (n: number) =>
      n === 0
        ? 'No messages left today'
        : n === 1
          ? '1 message left today'
          : `${n} messages left today`,
    problems: {
      offline: 'Couldn’t reach the assistant. Check your connection.',
      signIn: 'The assistant answers only students who are connected with Google.',
      busy: 'The assistant is busy right now. Try again in a minute.',
      limit: 'You have used all of today’s messages. You can write again tomorrow.',
      siteLimit: 'The assistant has used up today’s messages for all students. Try again tomorrow.',
      resting: 'The assistant is stuck and needs a break before it can answer.',
      failed: 'The assistant didn’t manage to answer.',
      locked:
        'This PDF is locked with a password. Save a copy without it, or add a photo of the page.',
      file: 'This file couldn’t be read. Try a PDF, a photo or the calendar file from Moodle.',
    },
  },

  quips,
}

export type Messages = typeof en
