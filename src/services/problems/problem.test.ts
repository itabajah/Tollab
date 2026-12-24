import rules from '../../../database.rules.json'
import { describeProblem, type ProblemKind } from './problem'

const SECRET = 'אלגוריתמים 1, grade 58'

function failure(message: string, stack: string, extra: object = {}): Error {
  return Object.assign(new Error(message), { stack: `Error: ${message}\n${stack}` }, extra)
}

describe('describeProblem', () => {
  it('takes the code and the place, and nothing of the message', () => {
    const error = failure(SECRET, '    at x (https://tollab.co.il/assets/index-Bx1.js:3:1204)')
    expect(describeProblem('crash', error)).toEqual({
      kind: 'crash',
      code: 'Error',
      where: 'index-Bx1.js:3:1204',
    })
  })

  it('reads the stack of Firefox and Safari', () => {
    const error = failure('x', 'f@https://tollab.co.il/assets/react-9.js:1:22')
    expect(describeProblem('crash', error).where).toBe('react-9.js:1:22')
  })

  it('does not take a place, a code or a type that the message or data made up', () => {
    const error = failure(`/assets/${'grade58'}.js:1:1`, '', { code: SECRET, name: SECRET })
    expect(describeProblem('crash', error)).toEqual({ kind: 'crash', code: 'unknown', where: '' })
  })

  it('names a refused database request in both spellings', () => {
    for (const message of ['Permission denied', 'permission_denied at /tollab/users/u1/data']) {
      expect(describeProblem('sync-failed', new Error(message)).code).toBe('PERMISSION_DENIED')
    }
  })

  it('copes with something that is not an error', () => {
    for (const thrown of [undefined, null, SECRET, 5]) {
      expect(describeProblem('crash', thrown).code).toBe('unknown')
    }
  })

  it('uses only kinds the database rules accept', () => {
    const accepted = rules.rules.tollab.problems.$uid.$kind['.validate']
    const kinds: Record<ProblemKind, true> = {
      crash: true,
      'save-failed': true,
      'save-unreadable': true,
      'sync-failed': true,
      'sync-unreadable': true,
    }
    expect(accepted).toContain(`/^(${Object.keys(kinds).join('|')})$/`)
  })
})
