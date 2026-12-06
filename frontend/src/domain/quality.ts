export interface BandRange {
  level: string
  min: number
  max: number
}

const EPSILON = 1e-9

/**
 * Problems of the bands of one metric: reversed bounds, overlaps, and parts of [0, 1] left uncovered.
 * Bands that only touch (one ends where the next starts) are fine.
 */
export function bandIssues(bands: BandRange[]): string[] {
  const issues: string[] = []
  for (const band of bands) {
    if (!(band.min < band.max)) issues.push(`The ${band.level} band has a minimum that is not below its maximum.`)
  }
  const sorted = bands.filter((b) => b.min < b.max).sort((a, b) => a.min - b.min)
  if (!sorted.length) return [...issues, 'No band covers the range from 0 to 1.']
  if (sorted[0].min > EPSILON) issues.push(`No band covers the values from 0 to ${sorted[0].min}.`)
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1]
    const current = sorted[i]
    if (current.min < previous.max - EPSILON) {
      issues.push(`The ${previous.level} and ${current.level} bands overlap between ${current.min} and ${Math.min(previous.max, current.max)}.`)
    } else if (current.min > previous.max + EPSILON) {
      issues.push(`No band covers the values from ${previous.max} to ${current.min}.`)
    }
  }
  const top = Math.max(...sorted.map((b) => b.max))
  if (top < 1 - EPSILON) issues.push(`No band covers the values from ${top} to 1.`)
  return issues
}
