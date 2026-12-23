import { screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const section = () => within(screen.getByRole('region', { name: 'Homework grade' }))
const page = (fields: object = {}) => {
  const app = renderApp({
    address: '#/course/calc',
    semester: winter({ courses: [{ ...courses[0]!, ...fields }, courses[1]!] }),
  })
  return { ...app, course: () => app.semesterNow().courses[0]! }
}
const sheets = {
  id: 'g',
  name: 'Sheet',
  total: 12,
  required: 10,
  weight: 5,
  rule: 'magen' as const,
}

describe('HomeworkGradeSection', () => {
  it('takes the rules of a course, and finds the homework they are for', async () => {
    const { user, course } = page()
    await user.click(section().getByRole('button', { name: 'Add homework rules' }))
    await user.type(section().getByLabelText('Kind of homework'), 'Sheet')
    await user.type(section().getByLabelText('How many are given'), '12')
    await user.type(section().getByLabelText('How many are required'), '10')
    await user.type(section().getByLabelText('% of final grade'), '5')
    await user.type(section().getByLabelText('Already handed in, not in Tollab'), '3')
    await user.click(section().getByRole('button', { name: /^Magen/ }))
    await user.click(section().getByRole('button', { name: 'Sheet 9' })) // it matched; take it out
    await user.click(section().getByRole('button', { name: 'Save' }))

    expect(course().homeworkGroups).toMatchObject([
      { name: 'Sheet', total: 12, required: 10, weight: 5, rule: 'magen', doneElsewhere: 3 },
    ])
    const { id } = course().homeworkGroups[0]!
    expect(course().homework.map((hw) => hw.groupId)).toEqual([id, '', id])
    expect(section().getByText('4 of 10 handed in')).toBeInTheDocument()
    expect(section().getByText('6 more to hand in, 1 can be skipped')).toBeInTheDocument()
    expect(section().getByText('5% of the final grade, Magen')).toBeInTheDocument()
  })

  it('says what is wrong with the numbers', async () => {
    const { user, course } = page()
    await user.click(section().getByRole('button', { name: 'Add homework rules' }))
    const save = () => user.click(section().getByRole('button', { name: 'Save' }))
    const field = (name: string) => section().getByLabelText(name)
    await save()
    expect(section().getByRole('alert')).toHaveTextContent('Write what kind it is')
    await user.type(field('Kind of homework'), 'Wet')
    await user.type(field('How many are given'), '5.5')
    await save()
    expect(section().getByRole('alert')).toHaveTextContent('whole numbers')
    await user.clear(field('How many are given'))
    await user.type(field('How many are given'), '5')
    await user.type(field('How many are required'), '6')
    await save()
    expect(section().getByRole('alert')).toHaveTextContent('More are required than given')
    await user.clear(field('How many are required'))
    await user.type(field('% of final grade'), '120')
    await save()
    expect(section().getByRole('alert')).toHaveTextContent('percentage')
    await user.keyboard('{Escape}')
    expect(course().homeworkGroups).toEqual([])
  })

  it('counts marks, which are entered with the homework', async () => {
    const { user, course } = page({ homeworkGroups: [sheets] })
    const homework = within(screen.getByRole('region', { name: 'Homework' }))
    await user.click(homework.getByRole('button', { name: /Sheet 7/ }))
    await user.selectOptions(homework.getByLabelText('Counts as'), 'Sheet')
    await user.type(homework.getByLabelText('Mark'), '9x')
    expect(homework.getByRole('alert')).toHaveTextContent('Enter a mark')
    await user.type(homework.getByLabelText('Mark'), '{Backspace}0')
    expect(course().homework.find((h) => h.id === 'done')).toMatchObject({ groupId: 'g', mark: 90 })
    expect(section().getByText('Mark so far 90, from 1 mark')).toBeInTheDocument()
    expect(section().getByText('0.5 of 5 points of the final grade so far')).toBeInTheDocument()
    await user.clear(homework.getByLabelText('Mark'))
    expect(course().homework.find((h) => h.id === 'done')!.mark).toBeNull()
  })

  it('keeps the exam grade that homework needs', async () => {
    const { user, course } = page({ homeworkGroups: [sheets] })
    await user.click(section().getByRole('button', { name: /Exam grade needed/ }))
    await user.type(section().getByLabelText('Exam grade needed'), '155{Enter}')
    expect(section().getByRole('alert')).toBeInTheDocument()
    await user.clear(section().getByLabelText('Exam grade needed'))
    await user.type(section().getByLabelText('Exam grade needed'), '55{Enter}')
    expect(course().homeworkMinExam).toBe(55)
  })

  it('deletes a kind and keeps its homework, with undo', async () => {
    const { user, course } = page({
      homeworkGroups: [sheets],
      homework: [{ id: 'h', title: 'Sheet 1', dueDate: '', groupId: 'g' }],
    })
    await user.click(section().getByRole('button', { name: /^Sheet/ }))
    await user.click(section().getByRole('button', { name: 'Delete' }))
    expect(course()).toMatchObject({ homeworkGroups: [], homework: [{ id: 'h', groupId: '' }] })
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(course()).toMatchObject({ homeworkGroups: [{ id: 'g' }], homework: [{ groupId: 'g' }] })
  })

  it('puts new homework in the kind its title names, unless another is picked', async () => {
    const { user, course } = page({ homeworkGroups: [sheets, { ...sheets, id: 'w', name: 'Wet' }] })
    const add = async (text: string, pick?: string) => {
      await user.click(
        within(screen.getByRole('region', { name: 'Homework' })).getByRole('button', {
          name: 'Add homework',
        }),
      )
      const dialog = within(await screen.findByRole('dialog'))
      await user.type(dialog.getByLabelText(/Type it/), text)
      if (pick) await user.click(dialog.getByRole('button', { name: pick }))
      await user.type(dialog.getByLabelText(/Type it/), '{Enter}')
    }
    await add('Sheet 10')
    expect(course().homework.at(-1)).toMatchObject({ title: 'Sheet 10', groupId: 'g' })
    await add('Sheet 11', 'Wet')
    expect(course().homework.at(-1)).toMatchObject({ title: 'Sheet 11', groupId: 'w' })
  })
})
