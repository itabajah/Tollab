import { classLabel, classTypeName } from './classType'

describe('class names', () => {
  it('uses the type, or the title of another kind of class', () => {
    expect(classTypeName({ type: 'lecture', title: '' })).toBe('Lecture')
    expect(classTypeName({ type: 'other', title: 'יוגה' })).toBe('יוגה')
    expect(classLabel({ type: 'tutorial', title: '', number: '11' })).toBe('Tutorial 11')
    expect(classLabel({ type: 'other', title: '', number: '' })).toBe('')
  })
})
