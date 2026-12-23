import type { ClassType } from '@/domain/model'

/** What Cheesefork and the Technion catalog call each kind of class. */
const TYPES: ReadonlyArray<[word: string, type: ClassType]> = [
  ['הרצאה', 'lecture'],
  ['תרגול', 'tutorial'],
  ['תרגיל', 'tutorial'],
  ['מעבדה', 'lab'],
  ['סמינר', 'seminar'],
  ['פרויקט', 'project'],
]

/** A sports class is called by its sport, so any other text is kept as the title. */
export function parseClassType(text: string): { type: ClassType; title: string } {
  const title = text.replace(/\s+/g, ' ').trim()
  const known = TYPES.find(([word]) => title === word)
  return known ? { type: known[1], title: '' } : { type: 'other', title }
}
