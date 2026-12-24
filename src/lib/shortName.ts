/** Two letters for a course where its name doesn't fit: "מבני נתונים" is "מנ", "Physics 2" is "P2". */
export function shortName(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? []
  const first = words[0]
  if (!first) return '?'
  const start = (word: string) => [...word][0]!.toUpperCase()
  return words[1] ? start(first) + start(words[1]) : [...first].slice(0, 2).join('')
}
