import { semesterSchema } from '@/domain/model'

/** A Wednesday evening in the ninth week. */
export const NOW = new Date(2026, 11, 23, 18, 0)

/** A made-up semester. The ids say nothing about what they stand for, as in the app. */
export const semester = semesterSchema.parse({
  id: 'sem',
  name: 'Winter 2026-2027',
  startDate: '2026-10-25',
  endDate: '2027-01-28',
  courses: [
    {
      id: 'mzq81k',
      name: 'אלגוריתמים 1',
      color: 'hsl(210, 45%, 50%)',
      grade: '93',
      schedule: [
        { id: 'c1', day: 3, start: '10:30', end: '12:30', type: 'lecture' },
        { id: 'c8', day: 0, start: '14:30', end: '15:30', type: 'tutorial' },
      ],
      recordings: {
        tabs: [
          {
            id: 'lectures',
            name: 'Lectures',
            items: [
              { id: 'v7dk2', name: 'הרצאה 1', watched: true },
              { id: 'vq03s', name: 'הרצאה 2' },
              { id: 'v9xe1', name: 'הרצאה 3' },
            ],
          },
          { id: 'tutorials', name: 'Tutorials', items: [{ id: 'vb5h8', name: 'תרגול 1' }] },
        ],
      },
      exams: { moedA: '2027-02-14', moedAStart: '09:00', moedB: '2027-03-14' },
      homework: [
        { id: 'h7f2aa', title: 'תרגיל 1', dueDate: '2026-12-06', completed: true },
        { id: 'h0k3vd', title: 'תרגיל 2', dueDate: '2026-12-20', dueTime: '23:59' },
        { id: 'hq95tz', title: 'תרגיל 3', dueDate: '2026-12-24', dueTime: '23:59' },
      ],
    },
    {
      id: 'b04xwe',
      name: 'פיזיקה 2ממ',
      color: 'hsl(20, 45%, 50%)',
      exams: { moedA: '2027-02-21', moedAStart: '09:00' },
      midterms: [{ id: 'm5', moed: 'A', date: '2027-01-04', start: '17:30' }],
      homework: [
        { id: 'hc17np', title: 'גיליון 5', dueDate: '2026-12-22', completed: true },
        { id: 'hw62sj', title: 'גיליון 6', dueDate: '2026-12-29', dueTime: '22:00' },
      ],
    },
    {
      id: 'r9u3cy',
      name: 'חשבון אינפיניטסימלי 2',
      color: 'hsl(120, 45%, 40%)',
      exams: { moedA: '2027-02-08' },
      homework: [{ id: 'he48bg', title: 'שיעורי בית 8', dueDate: '2026-12-27' }],
    },
    {
      id: 'k2pp7d',
      name: 'Introduction to Economics',
      color: 'hsl(280, 45%, 50%)',
      homework: [{ id: 'hx30lo', title: 'Problem set 4', dueDate: '2027-01-05' }],
    },
  ],
  studyPlan: {
    hoursByWeekday: [3, 3, 3, 3, 3, 2, 0],
    hours: { 'mzq81k:A': 20, 'r9u3cy:A': 30 },
  },
})
