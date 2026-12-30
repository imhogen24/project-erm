import { daysBetween, plus } from "@/lib/project-calendar"

const WEEK = 7

// The semester as one line from its first day to its last: the end of its weeks, the
// defence or the last target date, whichever is later. Places are parts of it, from 0 to 1.
export type Semester = { start: string; days: number }

export function semesterOf({
  start,
  weeks,
  defence,
  targets,
}: {
  start: string
  weeks: number
  defence: string
  targets: readonly string[]
}): Semester | undefined {
  if (!start) {
    return undefined
  }

  const end = [plus(start, weeks * WEEK), defence, ...targets]
    .filter((day) => day !== "")
    .toSorted()
    .at(-1)!

  const days = daysBetween(start, end)

  return days > 0 ? { start, days } : undefined
}

// Where a day stands on it, or nothing for a day before or after it.
export function placeOn(
  { start, days }: Semester,
  day: string
): number | undefined {
  const at = daysBetween(start, day) / days

  return at >= 0 && at <= 1 ? at : undefined
}

// Where a phase stands on it. Nothing while a date is missing, or the phase ends before it
// starts.
export function spanOn(
  semester: Semester,
  { start, target }: { start: string; target: string }
): { from: number; to: number } | undefined {
  if (!start || !target || target <= start) {
    return undefined
  }

  const from = placeOn(semester, start)
  const to = placeOn(semester, target)

  return from === undefined || to === undefined ? undefined : { from, to }
}

const MOST_NAMED = 6

// The weeks on its scale: each has a line, and as many are named as can be read.
export function weeksOn(
  semester: Semester
): { number: number; at: number; isNamed: boolean }[] {
  const all = Math.ceil(semester.days / WEEK)
  const step = Math.max(1, Math.ceil(all / MOST_NAMED))

  return Array.from({ length: all }, (_, index) => ({
    number: index + 1,
    at: (index * WEEK) / semester.days,
    isNamed: index % step === 0,
  }))
}
