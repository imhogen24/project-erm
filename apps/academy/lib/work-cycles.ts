import {
  daysBetween,
  plus,
  weeksText,
  type DatedPhase,
} from "@/lib/project-calendar"

// The semester cut into cycles of two weeks, as pure functions of the agreed calendar
// (tab AC0-04 Cycle Planner). Days are text, such as 2027-01-04.

const CYCLE_DAYS = 14

// From the calendar's start date to the target date of the last phase.
export type Semester = { start: string; end: string }

export type Cycle = {
  number: number
  // "Weeks 1–2", or "Week 15" for a last one that is shorter.
  weeks: string
  from: string
  // The day the next one begins.
  to: string
}

// The cycle that ends on this day or first after it, for the days from the start on.
const cycleAfter = (start: string, day: string) =>
  Math.max(1, Math.ceil(daysBetween(start, day) / CYCLE_DAYS))

const countOf = ({ start, end }: Semester) => cycleAfter(start, end)

// The cycle a day belongs to: the first before the semester, the last after it.
export const cycleOf = (semester: Semester, day: string): number =>
  Math.min(countOf(semester), cycleAfter(semester.start, day))

// The last one ends with the semester, so it can be shorter than the others.
export const cyclesOf = (semester: Semester): Cycle[] =>
  Array.from({ length: countOf(semester) }, (_, index) => {
    const { start, end } = semester
    const from = plus(start, index * CYCLE_DAYS)
    const full = plus(from, CYCLE_DAYS)
    const to = full < end ? full : end

    return {
      number: index + 1,
      weeks:
        weeksText({ calendarStart: start, start: from, target: to }) ?? "-",
      from,
      to,
    }
  })

// Nothing without a start date or a target date of a phase on the route.
export function semesterOf(
  start: string | null | undefined,
  phases: readonly Pick<DatedPhase, "target">[]
): Semester | undefined {
  const end = phases.findLast(({ target }) => target)?.target

  return start && end ? { start, end } : undefined
}
