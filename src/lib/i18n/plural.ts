import type { Language } from './languages'

/** Texts by amount, where '#' is the number. */
type Forms<Needed extends string> = Readonly<Record<Needed, string>> &
  Partial<Readonly<Record<Intl.LDMLPluralRule, string>>>

/**
 * Picks the form a number takes. `Needed` names the forms the language has, so
 * that a text that lacks one doesn't compile: Hebrew has one for exactly two,
 * Arabic also for 3 to 10 and for 11 to 99.
 */
export function pluralsOf<Needed extends string>(language: Language) {
  const rules = new Intl.PluralRules(language)
  return (n: number, forms: Forms<Needed | 'other'>): string => {
    const form: string = forms[rules.select(n)] ?? forms.other
    return form.replaceAll('#', String(n))
  }
}
