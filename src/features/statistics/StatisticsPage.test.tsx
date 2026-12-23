import { screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const region = (name: string) => screen.queryByRole('region', { name })

describe('StatisticsPage', () => {
  it('opens from Courses and shows only the parts that have something', async () => {
    const { open } = renderApp({ address: '#/courses' })
    expect(screen.getByRole('link', { name: 'Statistics' })).toHaveAttribute('href', '#/statistics')
    await open('#/statistics')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Statistics')
    expect(within(region('Homework')!).getAllByRole('listitem')[0]).toHaveTextContent('1 of 3')
    expect(region('Recordings')).toHaveTextContent('1 of 21 to watch')
    expect(region('The weeks ahead')).toHaveTextContent('This week1 to hand in')
    for (const name of ['Average', 'Homework grade', 'Study hours for exams'])
      expect(region(name)).toBeNull()
  })

  it('shows grades, magen progress and study hours once they are there', () => {
    renderApp({
      address: '#/statistics',
      semester: winter({
        courses: [
          {
            ...courses[0]!,
            points: '5',
            grade: '80',
            homeworkGroups: [
              { id: 'g', name: 'Webwork', total: 12, required: 10, doneElsewhere: 7 },
            ],
          },
          { ...courses[1]!, points: '5', grade: '90' },
        ],
        studyPlan: { hours: { 'calc:A': 20 } },
      }),
    })
    expect(region('Average')).toHaveTextContent('85, from 10 points')
    expect(region('Average')).toHaveTextContent('Algebra+5')
    expect(region('Average')).toHaveTextContent('−5')
    expect(region('Homework grade')).toHaveTextContent('7 of 10 handed in')
    expect(region('Study hours for exams')).toHaveTextContent('of 20 h')
  })

  it('compares the average with the target', async () => {
    const { session, open } = renderApp({
      semester: winter({ courses: [{ ...courses[0]!, points: '5', grade: '80' }] }),
    })
    session.appStore.getState().updateGradeGoal({ target: 85 })
    await open('#/statistics')
    expect(screen.getByText('5 below your target of 85')).toBeInTheDocument()
  })

  it('says what will be here when there is nothing yet', () => {
    renderApp({ address: '#/statistics', semester: winter({ courses: [] }) })
    expect(screen.getByText(/statistics build up here/)).toBeInTheDocument()
  })
})
