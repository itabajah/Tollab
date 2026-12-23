import { t } from '@/lib/i18n'
import { stableIndex } from '@/lib/stableIndex'

/**
 * The line of humor under the facts on Today. The facts are in the block above
 * it, so a quip is pure flavor. A few apply only in context (`requires`), such
 * as a late-night line.
 */

/** The situations that have their own lines. */
export type QuipKind =
  | 'no_schedule'
  | 'class_now'
  | 'class_soon'
  | 'class_next'
  | 'hw_overdue'
  | 'hw_today'
  | 'hw_tomorrow'
  | 'exam_today'
  | 'exam_tomorrow'
  | 'exam_soon'
  | 'exam'
  | 'late_night'
  | 'weekend'
  | 'no_classes_today'
  | 'done_today'
  | 'all_clear'

export interface Quip {
  text: string
  /** Variable names that must be present (non-empty) for this quip to apply. */
  requires?: readonly string[]
}

/** Each language has its own lines, not translations of each other. */
export type QuipCatalog = Record<QuipKind, readonly (string | Quip)[]>

/**
 * Renders every applicable quip for a kind: conditional quips are dropped when
 * a required variable is missing/empty, placeholders are filled (unknown ones
 * become ''), and whitespace is collapsed. Always non-empty: every kind has at
 * least one unconditional quip.
 */
export function renderQuips(kind: QuipKind, vars: Record<string, string>): string[] {
  const out: string[] = []
  for (const entry of t.quips[kind]) {
    const quip: Quip = typeof entry === 'string' ? { text: entry } : entry
    if (quip.requires?.some((name) => !vars[name])) continue
    out.push(
      quip.text
        .replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
  }
  return out
}

/** One of the lines, chosen by `key`: the same key always gives the same line. */
export function pickQuip(kind: QuipKind, vars: Record<string, string>, key: string): string {
  const quips = renderQuips(kind, vars)
  return quips[stableIndex(`${kind}|${key}`, quips.length)] ?? ''
}
