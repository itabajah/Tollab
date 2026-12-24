import { appDataSchema } from '@/domain/model'
import { createAppStore } from './appStore'

const make = () =>
  createAppStore(
    appDataSchema.parse({
      semesters: [
        { id: 's', name: 'Winter 2026-2027', courses: [{ id: 'c', name: 'A', color: '' }] },
      ],
      lastModified: '',
    }),
    { now: () => new Date('2026-12-23T10:00:00Z') },
  )

describe('planning actions', () => {
  it('saves the grade goal', () => {
    const store = make()
    store.getState().updateGradeGoal({ target: 85 })
    expect(store.getState().data.gradeGoal).toEqual({ target: 85, priorPoints: 0, priorAverage: 0 })
    expect(store.getState().data.lastModified).not.toBe('')
  })

  it('saves part of a study plan', () => {
    const store = make()
    store.getState().updateStudyPlan('s', { hours: { 'c:A': 10 } })
    expect(store.getState().data.semesters[0]?.studyPlan.hours).toEqual({ 'c:A': 10 })
  })

  it('does not count an unchanged value as an edit', () => {
    const store = make()
    store.getState().updateGradeGoal({ target: null })
    store.getState().updateStudyPlan('s', { hours: {} })
    expect(store.getState().data.lastModified).toBe('')
  })
})
