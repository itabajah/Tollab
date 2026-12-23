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

type Catalog = Record<QuipKind, readonly (string | Quip)[]>

const LATE: Quip[] = [
  { text: "It's {time}. Sleep now, sprint tomorrow.", requires: ['late'] },
  { text: '{time}. Nothing good gets written after midnight. Rest.', requires: ['late'] },
]

export const QUIPS: Catalog = {
  no_schedule: [
    "You're free… but also in danger.",
    'Add class times and stop living on hard mode.',
    'The calendar is offended.',
    "Either you're a genius or the timetable is missing.",
  ],
  class_now: [
    'Be academically present™.',
    'שיעור עכשיו. פוקוס.',
    'Notes time.',
    'No disappearing.',
    'Breaking news: lecture is live. Your attendance is not.',
    'This is not a drill. This is a lecture. עכשיו.',
    "Pretend you're not multitasking.",
    'Act natural.',
    'Phone down gently.',
    "We're going in.",
    'Minimize chaos. Maximize notes.',
    'Your only job is to exist and absorb.',
  ],
  class_soon: [
    'This is your warning shot.',
    'Shoes. Keys. Brain. Go.',
    'Leave now like you meant it.',
    'Stop side quests. Start main quest.',
  ],
  class_next: [
    'Do not be late.',
    'Shoes on. Brain on.',
    'Speedrun: arrive before {start}.',
    'Time to switch to campus-mode.',
    'Main quest > side quests.',
    'Grab water, keys, dignity.',
    'If you leave on time, you can arrive like you meant to.',
    'The bed is a liar.',
    "Don't let it surprise you.",
    'Your backpack misses you.',
    { text: 'Free for {free} — enough for a homework sprint.', requires: ['free'] },
  ],
  hw_overdue: [
    'Future you is not impressed.',
    "That's not a flex.",
    'The deadline left without you.',
    'Congratulations, you unlocked: OVERDUE MODE.',
    "We're not saying panic… but.",
    'Friendly reminder with a tiny scream.',
    'Damage control, not self-hate.',
    'Step 1: open it. Step 2: do literally anything.',
    'We can still clutch. Open it and do ONE thing.',
    'Calm. Open it. Tiny progress. Win.',
  ],
  hw_today: [
    'Do it. Now.',
    'Quick win?',
    'Chef, start cooking.',
    'Tomorrow-you will send a thank-you note.',
    'No drama, just results.',
    'We can do hard things.',
    'Do it messy, do it done.',
    'A 60% done is still 100% submitted.',
    'Your keyboard is about to see things.',
    'This is your montage moment.',
    'Enter goblin mode (but submit).',
    { text: "You're free for {free}. That's a submission window.", requires: ['free'] },
  ],
  hw_tomorrow: [
    'Do future-you a favor.',
    'Start now and avoid the 2am arc.',
    'Begin the ritual.',
    'One small chunk today = massive relief.',
    { text: "You're free for {free} — a head start fits.", requires: ['free'] },
    ...LATE,
  ],
  exam_today: [
    'Minimal panic. Maximum focus.',
    "Today's boss fight. You've got this.",
    'Eat. Breathe. Destroy the questions politely.',
  ],
  exam_tomorrow: [
    'Tonight is for a calm review.',
    'Sleep is part of the strategy.',
    'One last pass, then rest.',
  ],
  exam_soon: [
    'Boss-fight territory.',
    'Start with the easiest topic.',
    'No panic. Just a plan.',
    'This is where the training arc becomes real.',
    ...LATE,
  ],
  exam: [
    'Good luck.',
    'Time to become unstoppable.',
    'Start with one topic today.',
    'Training arc begins.',
    'You got this.',
    "Today's plan: one PDF, no chaos.",
    'One page at a time.',
    'One tiny topic today. Win tomorrow.',
    "Don't let it spawn-camp you.",
    ...LATE,
  ],
  late_night: [
    "If you're still studying, respect. If not… sleep.exe?",
    'Hydrate, stretch, and maybe close TikTok.',
    'Your brain deserves a break. Or a tiny homework sprint.',
    'Night owl energy. Keep it clean: 20 min work, then sleep.',
    "If you're here by choice, you're powerful. If not, blink twice.",
    'This is either dedication or a sleep schedule crime scene.',
  ],
  weekend: [
    'Future-you would love 30 minutes of progress.',
    'You can rest *and* do one tiny task. Balance.',
    'Side quests: choose a homework and delete it from existence.',
    "Recharge… then do one thing so Sunday doesn't jump-scare you.",
    'A little progress now = maximum peace later.',
  ],
  no_classes_today: [
    'Suspiciously peaceful.',
    'Use this power wisely.',
    'Side quest: do homework before it becomes a boss fight.',
    'Your one chance to get ahead before chaos returns.',
    'Please do not spend this blessing on scrolling.',
  ],
  done_today: [
    'Debrief: what did we learn? (Kidding. Rest.)',
    "Homework o'clock or nap o'clock. Choose wisely.",
    'You survived. Reward yourself responsibly.',
    'Campus mode: off. Brain: still allowed.',
  ],
  all_clear: [
    'Enjoy the calm (and maybe study anyway).',
    'Nothing urgent. This is your chance to get ahead.',
    'No immediate fires. Keep it that way.',
    'Who are you and what did you do with you?',
    'This is rare. Cherish it.',
    "Suspicious… but we'll take it.",
    "Don't panic—this feeling is allowed.",
    'Universe is buffering. Enjoy.',
  ],
}

/**
 * Renders every applicable quip for a kind: conditional quips are dropped when
 * a required variable is missing/empty, placeholders are filled (unknown ones
 * become ''), and whitespace is collapsed. Always non-empty: every kind has at
 * least one unconditional quip.
 */
export function renderQuips(kind: QuipKind, vars: Record<string, string>): string[] {
  const out: string[] = []
  for (const entry of QUIPS[kind]) {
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
