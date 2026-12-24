import rules from '../../../database.rules.json'
import { createPasses, markOf } from './passes'

function setup() {
  let time = 0
  const student = { id: 'u1' as string | null }
  /** The marks in the database, the newest last. */
  const marks: string[] = []
  const open = vi.fn(async (mark: string) => {
    if (student.id !== null) marks.splice(0, marks.length, mark)
    return student.id
  })
  const close = vi.fn(async () => void marks.splice(0))
  const passes = createPasses(
    { open, close },
    () => student.id,
    () => time,
  )
  return {
    passes,
    marks,
    open,
    close,
    student,
    wait: (minutes: number) => (time += minutes * 60_000),
  }
}

describe('createPasses', () => {
  it('shows the gate a secret, of which the database only has the hash', async () => {
    const { passes, marks } = setup()
    const pass = await passes.get()
    expect(pass).toMatch(/^u1\.[A-Za-z0-9_-]{43}$/)
    const secret = pass!.split('.')[1]!
    expect(marks).toEqual([await markOf(secret)])
    expect(marks[0]).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(marks[0]).not.toBe(secret)
  })

  it('uses a pass again while it is good, and then makes another', async () => {
    const { passes, open, wait } = setup()
    const first = await passes.get()
    wait(9)
    expect(await passes.get()).toBe(first)
    wait(2)
    expect(await passes.get()).not.toBe(first)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('makes a new one before the database stops taking the old one', () => {
    const { '.read': read } = rules.rules.tollab.assistantPasses.$uid.$mark
    expect(Number(/now - (\d+)$/.exec(read)?.[1])).toBeGreaterThan(10 * 60_000)
  })

  it('makes one new pass when several questions were refused at once', async () => {
    const { passes, open } = setup()
    await passes.get()
    const [a, b] = await Promise.all([passes.get(true), passes.get(true)])
    expect(a).toBe(b)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('has none for someone who isn’t signed in, and none of another account', async () => {
    const { passes, student } = setup()
    const first = await passes.get()
    student.id = 'u2'
    const second = await passes.get()
    expect(second).toMatch(/^u2\./)
    expect(second!.split('.')[1]).not.toBe(first!.split('.')[1])
    student.id = null
    expect(await passes.get()).toBeNull()
  })

  it('leaves no mark behind, even when one is just being made', async () => {
    const { passes, marks, open } = setup()
    let arrive = () => {}
    open.mockImplementationOnce(async (mark) => {
      await new Promise<void>((resolve) => (arrive = resolve))
      marks.push(mark)
      return 'u1'
    })
    const late = passes.get()
    const off = passes.revoke()
    await vi.waitFor(() => expect(open).toHaveBeenCalled())
    arrive()
    await Promise.all([late, off])
    expect(marks).toEqual([])
    // Turned on again: the pass from before is not used any more.
    expect(await passes.get()).not.toBe(await late)
  })

  it('doesn’t wait forever for a database it can’t reach, and tries again', async () => {
    vi.useFakeTimers()
    onTestFinished(() => void vi.useRealTimers())
    const { passes, open } = setup()
    open.mockReturnValueOnce(new Promise(() => {}))
    const failed = expect(passes.get()).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.waitFor(() => expect(open).toHaveBeenCalled())
    await vi.advanceTimersByTimeAsync(15_000)
    await failed
    expect(await passes.get()).toMatch(/^u1\./)
  })
})
