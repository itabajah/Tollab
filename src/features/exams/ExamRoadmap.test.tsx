import { screen, within } from '@testing-library/react'
import { courses, renderApp, winter } from '../../../tests/renderApp'

const roadmap = () => within(screen.getByRole('region', { name: 'Exam roadmap' }))
const open = (now?: string, semester = winter()) =>
  renderApp({ address: '#/exams', semester, ...(now ? { now } : {}) })
const stops = () => roadmap().getAllByRole('listitem')

describe('exam roadmap', () => {
  it('shows the exams in order with the days between them', () => {
    open()
    expect(stops()).toHaveLength(3)
    expect(stops()[0]).toHaveTextContent('Moed ASun 7 Feb')
    expect(stops()[0]).toHaveTextContent('In 46 days')
    expect(stops()[1]).toHaveTextContent('Algebra')
    expect(
      roadmap()
        .getAllByTestId('gap')
        .map((gap) => gap.textContent),
    ).toEqual(['7 days until the next exam', '21 days until the next exam'])
    expect(roadmap().getByRole('link', { name: 'Algebra' })).toHaveAttribute(
      'href',
      '#/course/algebra/exam/A',
    )
  })

  it('counts what is behind you and points at the next one', () => {
    open('2027-02-13T10:00')
    expect(roadmap().getByText('1 of 3 done')).toBeInTheDocument()
    expect(roadmap().getByText('Algebra', { selector: 'p bdi' }).parentElement).toHaveTextContent(
      'Next: Algebra, tomorrow',
    )
    expect(stops()[0]).toHaveTextContent('6 days ago')
    expect(stops()[1]!.querySelector('[data-state=next]')).toHaveTextContent('Tomorrow')
  })

  it('says so when all exams are over', () => {
    open('2027-04-01T10:00')
    expect(roadmap().getByText('All of them are behind you.')).toBeInTheDocument()
  })

  it('shows one moed at a time, or the midterms', async () => {
    const { user } = open(
      undefined,
      winter({
        courses: [{ ...courses[0]!, midterms: [{ id: 'm', date: '2026-12-30' }] }, courses[1]!],
      }),
    )
    expect(stops()).toHaveLength(4)
    await user.click(roadmap().getByRole('button', { name: 'Moed B' }))
    expect(stops()).toHaveLength(1)
    await user.click(roadmap().getByRole('button', { name: 'Midterms' }))
    expect(stops()[0]).toHaveTextContent('Midterm')
    await user.click(roadmap().getByRole('button', { name: 'All' }))
    expect(stops()).toHaveLength(4)
  })

  it('puts exams of one day together and warns when they overlap', () => {
    const exams = { moedA: '2027-02-07', moedAStart: '09:00', moedAEnd: '12:00' }
    open(undefined, winter({ courses: courses.map((course) => ({ ...course, exams })) }))
    expect(stops()).toHaveLength(1)
    expect(stops()[0]).toHaveTextContent('2 exams on one day, at the same time')
  })

  it('shows how far the preparation is', () => {
    open(
      undefined,
      winter({
        studyPlan: {
          hours: { 'calc:A': 20 },
          sessions: [{ id: 's', examId: 'calc:A', date: '2026-12-20', hours: 6, done: true }],
        },
      }),
    )
    expect(stops()[0]).toHaveTextContent('6 h of 20 h studied')
    expect(stops()[0]).toHaveTextContent('1 recording to watch')
    // Moed B of the same course does not repeat it.
    expect(stops()[2]).not.toHaveTextContent('recording')
  })

  it('leaves exams out, and puts back one or all', async () => {
    const { user, semesterNow } = open()
    const leaveOut = async (name: string) => {
      await user.click(screen.getByRole('button', { name: `Options for ${name}` }))
      await user.click(await screen.findByRole('menuitem', { name: 'Leave out of my plan' }))
    }
    await leaveOut('חשבון 1מ׳ Moed B')
    await user.click(screen.getByRole('button', { name: 'Put חשבון 1מ׳ Moed B back' }))
    expect(semesterNow().hiddenExamIds).toHaveLength(0)

    await leaveOut('חשבון 1מ׳ Moed A')
    await leaveOut('חשבון 1מ׳ Moed B')
    await leaveOut('Algebra Moed A')
    expect(roadmap().getByText(/You left all of these out/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Put all back' }))
    expect(semesterNow().hiddenExamIds).toHaveLength(0)
  })

  it('adds, edits and deletes an exam of one’s own', async () => {
    const custom = [{ id: 'x', name: 'English test', date: '2027-02-10' }]
    const { user, semesterNow } = open(undefined, winter({ customExams: custom }))
    await user.click(screen.getByRole('button', { name: 'Add another exam' }))
    expect(await screen.findByRole('dialog', { name: 'Add an exam' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(roadmap().getByRole('button', { name: 'English test' }))
    expect(await screen.findByRole('dialog', { name: 'Edit exam' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Options for English test' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(semesterNow().customExams).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(semesterNow().customExams).toHaveLength(1)
  })

  it('says where to add exams when there are none', () => {
    open(undefined, winter({ courses: [] }))
    expect(roadmap().getByText(/No exam dates yet/)).toBeInTheDocument()
  })
})
