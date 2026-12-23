import { createProblemReporter } from './problemReporter'

describe('createProblemReporter', () => {
  it('sends a kind of problem once per page load', () => {
    const send = vi.fn(async () => {})
    const reporter = createProblemReporter(send)
    reporter.setUser('u1')
    reporter.report('save-failed', new DOMException('full', 'QuotaExceededError'))
    reporter.report('save-failed')
    reporter.report('crash')
    expect(send.mock.calls).toEqual([
      ['u1', { kind: 'save-failed', code: 'QuotaExceededError', where: '' }],
      ['u1', { kind: 'crash', code: 'unknown', where: '' }],
    ])
  })

  it('waits for the sign-in, and sends nothing without one', () => {
    const send = vi.fn(async () => {})
    const reporter = createProblemReporter(send)
    reporter.report('save-unreadable')
    reporter.setUser(null)
    expect(send).not.toHaveBeenCalled()
    reporter.setUser('u1')
    reporter.setUser('u1')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('swallows a report that can’t be sent', async () => {
    const refused = createProblemReporter(() => Promise.reject(new Error('Permission denied')))
    refused.setUser('u1')
    refused.report('crash')
    const broken = createProblemReporter(() => {
      throw new Error('not loaded')
    })
    broken.setUser('u1')
    expect(() => broken.report('crash')).not.toThrow()
    await Promise.resolve()
  })
})
