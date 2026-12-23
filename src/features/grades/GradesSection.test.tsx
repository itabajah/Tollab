import { screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const grades = () => within(screen.getByRole('region', { name: 'Grades' }))
const semester = winter({
  courses: [
    { ...courses[0]!, points: '5', grade: '80' },
    { ...courses[1]!, points: '5' },
  ],
})

describe('GradesSection', () => {
  it('says what is needed for the target', async () => {
    const { user, session } = renderApp({ address: '#/courses', semester })
    expect(grades().getByText('80, from 5 points')).toBeInTheDocument()
    await user.click(grades().getByRole('button', { name: /Set a target/ }))
    await user.type(grades().getByLabelText('Target average'), '185{Enter}')
    expect(grades().getByRole('alert')).toHaveTextContent('from 0 to 100')
    await user.clear(grades().getByLabelText('Target average'))
    await user.type(grades().getByLabelText('Target average'), '85{Enter}')
    expect(grades().getByText(/you need 90 on average/)).toHaveTextContent('(5 points)')
    expect(session.appStore.getState().data.gradeGoal.target).toBe(85)
  })

  it('counts semesters that are not in Tollab', async () => {
    const { user } = renderApp({ address: '#/courses', semester })
    await user.click(grades().getByRole('button', { name: /Add average/ }))
    await user.type(grades().getByLabelText('Average'), '90')
    await user.click(grades().getByRole('button', { name: 'Save' }))
    expect(grades().getByRole('alert')).toHaveTextContent('how many points')
    await user.type(grades().getByLabelText('Points'), '15{Enter}')
    expect(grades().getByText('87.5, from 20 points')).toBeInTheDocument()
  })

  it('leaves out a course that is not in the average', async () => {
    const { user, open, semesterNow } = renderApp({ address: '#/course/calc', semester })
    await user.click(screen.getByRole('button', { name: /^In the average/ }))
    await user.selectOptions(screen.getByLabelText('In the average'), 'passFail')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(semesterNow().courses[0]!.gradeType).toBe('passFail')
    await open('#/courses')
    expect(grades().getByText('No grades yet')).toBeInTheDocument()
  })

  it('stays off Today until there is a grade or a target', async () => {
    const { open } = renderApp()
    expect(screen.queryByRole('region', { name: 'Grades' })).not.toBeInTheDocument()
    await open('#/courses')
    expect(grades().getByText(/2 courses have no points/)).toBeInTheDocument()
  })
})
