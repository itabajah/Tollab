/**
 * The direction most of a text is written in. `dir="auto"` goes by the first letter,
 * which turns an English sentence around when it starts with a Hebrew course name.
 */
export function textDirection(text: string): 'ltr' | 'rtl' | 'auto' {
  const rtl = text.match(/[\p{Script=Hebrew}\p{Script=Arabic}]/gu)?.length ?? 0
  const ltr = text.match(/\p{Script=Latin}/gu)?.length ?? 0
  return rtl === ltr ? 'auto' : rtl > ltr ? 'rtl' : 'ltr'
}
