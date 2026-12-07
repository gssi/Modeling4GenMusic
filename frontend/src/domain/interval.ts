/**
 * Interval pattern notation: melodic steps in semitones separated by spaces. Every step carries its
 * sign (`+3` up a minor third, `-2` down a major second); `0` repeats the note.
 * The backend validator accepts exactly the same grammar.
 */

export type IntervalParse = { ok: true; steps: number[] } | { ok: false; error: string }

/** Widest step that can be written: two octaves. */
export const MAX_STEP = 24

export function parseIntervals(expression: string | null | undefined): IntervalParse {
  if (!expression || !expression.trim()) return { ok: false, error: 'the pattern is empty' }
  const steps: number[] = []
  for (const text of expression.trim().split(/\s+/)) {
    if (!/^(0|[+-][1-9][0-9]?)$/.test(text)) {
      return { ok: false, error: `invalid step '${text}' (allowed: 0, or a signed number of semitones, such as +3 or -2)` }
    }
    const step = Number(text)
    if (Math.abs(step) > MAX_STEP) {
      return { ok: false, error: `step too wide '${text}' (at most ${MAX_STEP} semitones)` }
    }
    steps.push(step)
  }
  return { ok: true, steps }
}

export function isValidIntervals(expression: string | null | undefined): boolean {
  return parseIntervals(expression).ok
}

/** Widest step, whatever its direction. */
export function maxLeap(steps: number[]): number {
  return steps.reduce((widest, step) => Math.max(widest, Math.abs(step)), 0)
}

export function normalizeIntervals(steps: number[]): string {
  return steps.map((s) => (s > 0 ? `+${s}` : String(s))).join(' ')
}

const NAMES = [
  'unison',
  'minor second',
  'major second',
  'minor third',
  'major third',
  'perfect fourth',
  'tritone',
  'perfect fifth',
  'minor sixth',
  'major sixth',
  'minor seventh',
  'major seventh',
  'octave',
  'minor ninth',
  'major ninth',
  'minor tenth',
  'major tenth',
]

/** Name of an interval of that many semitones, for example "major sixth" for 9. */
export function intervalName(semitones: number): string {
  const size = Math.abs(semitones)
  return size < NAMES.length ? NAMES[size] : `${size} semitones`
}

/** The hand openings offered in the learner form, from a third to a tenth, in semitones. */
export const REACH_CHOICES: number[] = [3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]

/** How to write an interval pattern, for the people who type one. */
export const INTERVAL_HINT = 'Write the steps in signed semitones, separated by spaces: “+3 -2 +12” goes up a minor third, down a whole tone, up an octave.'
