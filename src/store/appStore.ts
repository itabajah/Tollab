import { createStore } from 'zustand/vanilla'
import { immer } from 'zustand/middleware/immer'
import { current, produce } from 'immer'
import {
  calendarSettingsSchema,
  courseSchema,
  gradeGoalSchema,
  semesterSchema,
  settingsSchema,
  studyPlanSchema,
  VALIDATION_LIMITS,
  type AppData,
  type CalendarSettings,
  type Course,
  type GradeGoal,
  type Homework,
  type HomeworkSort,
  type RecordingSort,
  type Semester,
  type Settings,
  type StudyPlanData,
} from '@/domain/model'
import { createSemester, semesterTerm, sortSemesters } from '@/domain/semester'
import { generateCourseColor } from '@/domain/colors'
import { courseDetailFields, moveCourseInList, type CourseInput } from '@/domain/course'
import { moveHomeworkAmongVisible, nextLinkLabel } from '@/domain/homework'
import {
  moveRecordingAmongVisible,
  generateRecordingName,
  canDeleteTab,
  canRenameTab,
  newCustomTabId,
} from '@/domain/recordings'
import { newId } from '@/domain/ids'
import { deepEqual } from '@/lib/deepEqual'

/** Detail fields patched by the course form (everything except id/recordings/homework). */
export type CourseDetailPatch = ReturnType<typeof courseDetailFields>
export type { CourseInput }
export type SemesterDates = Pick<Semester, 'startDate' | 'endDate' | 'daysOff' | 'term'>

/**
 * The per-profile application store: the active profile's AppData plus the
 * selected semester. Every local mutation stamps data.lastModified (used by
 * persistence and the cloud merge); setData does not — incoming profile /
 * remote data is authoritative.
 */
export interface AppStoreState {
  data: AppData
  currentSemesterId: string | null

  setData: (data: AppData) => void
  touch: () => void
  selectSemester: (id: string | null) => void
  addSemester: (name: string) => string
  renameSemester: (id: string, name: string) => void
  /** First and last day of classes, days off and catalog term. */
  updateSemesterDates: (id: string, patch: Partial<SemesterDates>) => void
  deleteSemester: (id: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  updateGradeGoal: (patch: Partial<GradeGoal>) => void
  updateStudyPlan: (semesterId: string, patch: Partial<StudyPlanData>) => void
  updateCalendarSettings: (semesterId: string, patch: Partial<CalendarSettings>) => void
  /** Sets the color scheme and regenerates every course color (legacy resetAllColors). */
  applyColorTheme: (colorTheme: Settings['colorTheme'], baseColorHue: number) => void

  // Courses (operate on the current semester)
  addCourse: (course: Course) => void
  removeCourse: (courseId: string) => void
  moveCourse: (courseId: string, delta: -1 | 1) => void
  updateCourseDetails: (courseId: string, patch: CourseDetailPatch) => void
  /** Escape hatch for homework/recording mutations: mutate the course draft in place. */
  updateCourse: (courseId: string, recipe: (course: Course) => void) => void

  // Homework (within a course of the current semester)
  addHomework: (courseId: string, title: string, dueDate: string, dueTime?: string) => string | null
  updateHomework: (
    courseId: string,
    homeworkId: string,
    patch: Partial<Pick<Homework, 'title' | 'dueDate' | 'dueTime' | 'notes' | 'groupId' | 'mark'>>,
  ) => void
  removeHomework: (courseId: string, homeworkId: string) => void
  toggleHomework: (courseId: string, homeworkId: string) => void
  moveHomework: (courseId: string, homeworkId: string, delta: -1 | 1) => void
  setHomeworkSort: (courseId: string, sort: HomeworkSort) => void
  addHomeworkLink: (courseId: string, homeworkId: string, url: string) => void
  updateHomeworkLink: (
    courseId: string,
    homeworkId: string,
    index: number,
    patch: { label?: string; url?: string },
  ) => void
  removeHomeworkLink: (courseId: string, homeworkId: string, index: number) => void
  setShowCompletedHomework: (courseId: string, show: boolean) => void

  // Recordings
  addRecording: (courseId: string, tabId: string, videoLink: string) => void
  addRecordings: (
    courseId: string,
    tabId: string,
    items: ReadonlyArray<{ name?: string; videoLink: string; slideLink?: string }>,
  ) => void
  updateRecording: (
    courseId: string,
    tabId: string,
    itemId: string,
    patch: { name?: string; videoLink?: string; slideLink?: string },
  ) => void
  removeRecording: (courseId: string, tabId: string, itemId: string) => void
  toggleRecording: (courseId: string, tabId: string, itemId: string) => void
  moveRecording: (courseId: string, tabId: string, itemId: string, delta: -1 | 1) => void
  setRecordingSort: (courseId: string, tabId: string, sort: RecordingSort) => void
  addRecordingTab: (courseId: string, name: string) => string
  renameRecordingTab: (courseId: string, tabId: string, name: string) => void
  clearRecordingTab: (courseId: string, tabId: string) => void
  deleteRecordingTab: (courseId: string, tabId: string) => void
}

export interface AppStoreOptions {
  now?: () => Date
}

function newestSemesterId(data: AppData): string | null {
  return sortSemesters(data.semesters)[0]?.id ?? null
}

/**
 * Runs a value through the schema that will read it back after a reload, so the
 * store can never hold something the next page load can't open. Returns null
 * when it isn't valid; keeps the original reference when nothing had to change.
 */
function readable<T>(schema: { safeParse: (v: unknown) => SafeResult<T> }, value: T): T | null {
  const result = schema.safeParse(value)
  if (!result.success) return null
  return deepEqual(result.data, value) ? value : result.data
}
type SafeResult<T> = { success: true; data: T } | { success: false }

export type AppStore = ReturnType<typeof createAppStore>

export function createAppStore(initial: AppData, options: AppStoreOptions = {}) {
  const now = options.now ?? (() => new Date())

  return createStore<AppStoreState>()(
    immer((set, get) => {
      const stamp = (draft: { data: AppData }) => {
        draft.data.lastModified = now().toISOString()
      }

      /** Finds a course in the currently-selected semester and mutates it. */
      const mutateCourse = (courseId: string, recipe: (course: Course) => void) =>
        set((s) => {
          const semester = s.data.semesters.find((sem) => sem.id === s.currentSemesterId)
          const index = semester?.courses.findIndex((c) => c.id === courseId) ?? -1
          if (!semester || index === -1) return
          // A no-op must not bump lastModified and then win an LWW merge against a
          // real edit from another device; this also makes the protected-tab
          // guards below true no-ops.
          const prev = current(semester.courses[index]!)
          const next = readable(courseSchema, produce(prev, recipe))
          if (next === null || deepEqual(next, prev)) return
          semester.courses[index] = next
          stamp(s)
        })

      return {
        data: initial,
        currentSemesterId: newestSemesterId(initial),

        setData: (data) =>
          set((s) => {
            s.data = data
            const stillExists =
              s.currentSemesterId !== null &&
              data.semesters.some((sem) => sem.id === s.currentSemesterId)
            if (!stillExists) s.currentSemesterId = newestSemesterId(data)
          }),

        touch: () => set(stamp),

        selectSemester: (id) =>
          set((s) => {
            s.currentSemesterId = id
          }),

        addSemester: (name) => {
          const semester = createSemester(name, newId())
          set((s) => {
            s.data.semesters.push(semester)
            s.currentSemesterId = semester.id
            stamp(s)
          })
          return semester.id
        },

        renameSemester: (id, name) =>
          set((s) => {
            const trimmed = name.trim().slice(0, VALIDATION_LIMITS.SEMESTER_NAME_MAX)
            if (!trimmed) return // never rename to blank (schema requires min length 1)
            const semester = s.data.semesters.find((sem) => sem.id === id)
            if (!semester || semester.name === trimmed) return
            semester.name = trimmed
            // The catalog follows the season and year of the name, when it has them.
            semester.term &&= semesterTerm({ name: trimmed, term: '' }) ?? semester.term
            stamp(s)
          }),

        updateSemesterDates: (id, patch) =>
          set((s) => {
            const index = s.data.semesters.findIndex((sem) => sem.id === id)
            if (index === -1) return
            const prev = current(s.data.semesters[index]!)
            const next = readable(semesterSchema, { ...prev, ...patch })
            if (next === null || deepEqual(next, prev)) return
            s.data.semesters[index] = next
            stamp(s)
          }),

        deleteSemester: (id) =>
          set((s) => {
            s.data.semesters = s.data.semesters.filter((sem) => sem.id !== id)
            if (s.currentSemesterId === id) {
              s.currentSemesterId = newestSemesterId(s.data)
            }
            stamp(s)
          }),

        updateSettings: (patch) =>
          set((s) => {
            const next = readable(settingsSchema, { ...current(s.data.settings), ...patch })
            if (next === null) return
            s.data.settings = next
            stamp(s)
          }),

        updateGradeGoal: (patch) =>
          set((s) => {
            const prev = current(s.data.gradeGoal)
            const next = readable(gradeGoalSchema, { ...prev, ...patch })
            if (next === null || deepEqual(next, prev)) return
            s.data.gradeGoal = next
            stamp(s)
          }),

        updateStudyPlan: (semesterId, patch) =>
          set((s) => {
            const semester = s.data.semesters.find((sem) => sem.id === semesterId)
            if (!semester) return
            const prev = current(semester.studyPlan)
            const next = readable(studyPlanSchema, { ...prev, ...patch })
            if (next === null || deepEqual(next, prev)) return
            semester.studyPlan = next
            stamp(s)
          }),

        updateCalendarSettings: (semesterId, patch) =>
          set((s) => {
            const semester = s.data.semesters.find((sem) => sem.id === semesterId)
            if (!semester) return
            const next = readable(calendarSettingsSchema, {
              ...current(semester.calendarSettings),
              ...patch,
            })
            if (next === null) return
            semester.calendarSettings = next
            stamp(s)
          }),

        applyColorTheme: (colorTheme, baseColorHue) =>
          set((s) => {
            s.data.settings.colorTheme = colorTheme
            s.data.settings.baseColorHue = baseColorHue
            for (const semester of s.data.semesters) {
              semester.courses.forEach((course, index) => {
                course.color = generateCourseColor(index, semester.courses.length, {
                  colorTheme,
                  baseColorHue,
                })
              })
            }
            stamp(s)
          }),

        addCourse: (course) =>
          set((s) => {
            const semester = s.data.semesters.find((sem) => sem.id === s.currentSemesterId)
            const next = readable(courseSchema, course)
            if (!semester || next === null) return
            semester.courses.push(next)
            stamp(s)
          }),

        removeCourse: (courseId) =>
          set((s) => {
            const semester = s.data.semesters.find((sem) => sem.id === s.currentSemesterId)
            if (!semester) return
            semester.courses = semester.courses.filter((c) => c.id !== courseId)
            // Drop what referred to this course's exams, so deleting a course
            // doesn't leave orphaned ids that sync forever.
            const orphaned = (id: string) => id.startsWith(`${courseId}:`)
            const { studyPlan } = semester
            semester.hiddenExamIds = semester.hiddenExamIds.filter((id) => !orphaned(id))
            studyPlan.sessions = studyPlan.sessions.filter((s) => !orphaned(s.examId))
            for (const id of Object.keys(studyPlan.hours)) {
              if (orphaned(id)) delete studyPlan.hours[id]
            }
            stamp(s)
          }),

        moveCourse: (courseId, delta) =>
          set((s) => {
            const semester = s.data.semesters.find((sem) => sem.id === s.currentSemesterId)
            if (!semester) return
            semester.courses = moveCourseInList(semester.courses, courseId, delta)
            stamp(s)
          }),

        updateCourseDetails: (courseId, patch) =>
          mutateCourse(courseId, (course) => {
            Object.assign(course, patch)
          }),

        updateCourse: (courseId, recipe) => mutateCourse(courseId, recipe),

        // -- Homework --------------------------------------------------------
        addHomework: (courseId, title, dueDate, dueTime = '') => {
          const trimmed = title.trim()
          if (trimmed.length === 0) return null
          const id = newId()
          mutateCourse(courseId, (course) => {
            course.homework.push({
              id,
              title: trimmed,
              dueDate,
              dueTime,
              completed: false,
              notes: '',
              links: [],
              groupId: '',
              mark: null,
            })
          })
          return id
        },

        updateHomework: (courseId, homeworkId, patch) =>
          mutateCourse(courseId, (course) => {
            const hw = course.homework.find((h) => h.id === homeworkId)
            if (!hw) return
            const { title, ...rest } = patch
            Object.assign(hw, rest)
            // A blank title is half-finished typing, not an edit to keep.
            if (title?.trim()) hw.title = title
          }),

        removeHomework: (courseId, homeworkId) =>
          mutateCourse(courseId, (course) => {
            course.homework = course.homework.filter((h) => h.id !== homeworkId)
          }),

        toggleHomework: (courseId, homeworkId) =>
          mutateCourse(courseId, (course) => {
            const hw = course.homework.find((h) => h.id === homeworkId)
            if (hw) hw.completed = !hw.completed
          }),

        moveHomework: (courseId, homeworkId, delta) =>
          mutateCourse(courseId, (course) => {
            // Reorder against the *visible* list so a move isn't silently swallowed
            // by an adjacent hidden (completed) item.
            const isVisible = (hw: Homework) => course.showCompletedHomework || !hw.completed
            course.homework = moveHomeworkAmongVisible(
              course.homework,
              homeworkId,
              delta,
              isVisible,
            )
          }),

        setHomeworkSort: (courseId, sort) =>
          mutateCourse(courseId, (course) => {
            course.homeworkSort = sort
          }),

        addHomeworkLink: (courseId, homeworkId, url) =>
          mutateCourse(courseId, (course) => {
            const hw = course.homework.find((h) => h.id === homeworkId)
            if (hw) hw.links.push({ label: nextLinkLabel(hw.links), url })
          }),

        updateHomeworkLink: (courseId, homeworkId, index, patch) =>
          mutateCourse(courseId, (course) => {
            const link = course.homework.find((h) => h.id === homeworkId)?.links[index]
            if (link) Object.assign(link, patch)
          }),

        removeHomeworkLink: (courseId, homeworkId, index) =>
          mutateCourse(courseId, (course) => {
            const hw = course.homework.find((h) => h.id === homeworkId)
            if (hw) hw.links = hw.links.filter((_, i) => i !== index)
          }),

        setShowCompletedHomework: (courseId, show) =>
          mutateCourse(courseId, (course) => {
            course.showCompletedHomework = show
          }),

        // -- Recordings ------------------------------------------------------
        addRecording: (courseId, tabId, videoLink) =>
          mutateCourse(courseId, (course) => {
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (!tab) return
            tab.items.push({
              id: newId(),
              name: generateRecordingName(tab.name, videoLink, tab.items.length),
              videoLink,
              slideLink: '',
              watched: false,
            })
          }),

        // Bulk add (playlist/folder import) — one mutation, one lastModified
        // stamp. A blank name falls back to the generated "Video N"/"Recording N".
        addRecordings: (courseId, tabId, items) =>
          mutateCourse(courseId, (course) => {
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (!tab || items.length === 0) return
            for (const item of items) {
              const name =
                item.name?.trim() ||
                generateRecordingName(tab.name, item.videoLink, tab.items.length)
              tab.items.push({
                id: newId(),
                name,
                videoLink: item.videoLink,
                slideLink: item.slideLink ?? '',
                watched: false,
              })
            }
          }),

        updateRecording: (courseId, tabId, itemId, patch) =>
          mutateCourse(courseId, (course) => {
            const item = course.recordings.tabs
              .find((t) => t.id === tabId)
              ?.items.find((i) => i.id === itemId)
            if (item) Object.assign(item, patch)
          }),

        removeRecording: (courseId, tabId, itemId) =>
          mutateCourse(courseId, (course) => {
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (tab) tab.items = tab.items.filter((i) => i.id !== itemId)
          }),

        toggleRecording: (courseId, tabId, itemId) =>
          mutateCourse(courseId, (course) => {
            const item = course.recordings.tabs
              .find((t) => t.id === tabId)
              ?.items.find((i) => i.id === itemId)
            if (item) item.watched = !item.watched
          }),

        moveRecording: (courseId, tabId, itemId, delta) => {
          // Reorder against the *visible* list so a move isn't silently swallowed
          // by an adjacent hidden (watched) item. Visibility is a global setting,
          // read here outside the recipe (which only receives the course).
          const showWatched = get().data.settings.showWatchedRecordings
          mutateCourse(courseId, (course) => {
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (tab)
              tab.items = moveRecordingAmongVisible(
                tab.items,
                itemId,
                delta,
                (item) => showWatched || !item.watched,
              )
          })
        },

        setRecordingSort: (courseId, tabId, sort) =>
          mutateCourse(courseId, (course) => {
            course.recordingsSort[tabId] = sort
          }),

        addRecordingTab: (courseId, name) => {
          const id = newCustomTabId()
          mutateCourse(courseId, (course) => {
            course.recordings.tabs.push({ id, name: name.trim() || 'Tab', items: [] })
          })
          return id
        },

        renameRecordingTab: (courseId, tabId, name) =>
          mutateCourse(courseId, (course) => {
            if (!canRenameTab(tabId)) return
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (tab) tab.name = name.trim() || tab.name
          }),

        clearRecordingTab: (courseId, tabId) =>
          mutateCourse(courseId, (course) => {
            const tab = course.recordings.tabs.find((t) => t.id === tabId)
            if (tab) tab.items = []
          }),

        deleteRecordingTab: (courseId, tabId) =>
          mutateCourse(courseId, (course) => {
            if (!canDeleteTab(tabId)) return
            course.recordings.tabs = course.recordings.tabs.filter((t) => t.id !== tabId)
          }),
      }
    }),
  )
}
