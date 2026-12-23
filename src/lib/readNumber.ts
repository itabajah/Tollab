/** The number from 0 to `max` that was typed; null when it is empty or anything else. */
export function readNumber(text: string, max: number): number | null {
  const value = text.trim() === '' ? NaN : Number(text)
  return value >= 0 && value <= max ? value : null
}
