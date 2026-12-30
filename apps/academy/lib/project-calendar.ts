import { addDays } from "@imhogen/engine/fields/follow-dates"
import { shownDay } from "@imhogen/engine/fields/shown-day"

// The sums behind a project's calendar. Days are text, such as 2027-01-04, so
// no time zone moves them.

const DAY_MS = 24 * 60 * 60 * 1000

const WEEK = 7

const SATURDAY = 6

const SUNDAY = 0

const timeOf = (day: string) => Date.parse(`${day}T00:00:00Z`)

export const dayOf = (time: Date) => time.toISOString().slice(0, 10)

export const daysBetween = (from: string, to: string) =>
  Math.round((timeOf(to) - timeOf(from)) / DAY_MS)

export const plus = (day: string, days: number) => addDays(day, days) ?? day

// Every phase has a share of the days, and the last two have more.
const SHARE = 2

const LAST_SHARE = 3

function fridayBefore(day: string): string {
  const weekday = new Date(timeOf(day)).getUTCDay()

  if (weekday === SATURDAY) {
    return plus(day, -1)
  }

  return weekday === SUNDAY ? plus(day, -2) : day
}

// The target date the app proposes for each of a route's phases, in order. The
// last always ends on the defence.
export function proposedDates({
  start,
  defence,
  phases,
}: {
  start: string
  defence: string
  phases: number
}): string[] {
  const shares = Array.from({ length: phases }, (_, index) =>
    index < phases - 2 ? SHARE : LAST_SHARE
  )

  const all = shares.reduce((sum, share) => sum + share, 0)
  const days = daysBetween(start, defence)

  return shares.map((_, index) => {
    if (index === phases - 1) {
      return defence
    }

    const upTo = shares
      .slice(0, index + 1)
      .reduce((sum, share) => sum + share, 0)

    // Math.round takes a half up.
    return fridayBefore(plus(start, Math.round((days * upTo) / all)))
  })
}

type PhaseDates = {
  calendarStart: string
  start: string
  target: string
}

// The first and the last week of a phase. Week 1 starts on the calendar's start
// date. A phase runs until the day before its target date. Nothing while a date
// is missing, or the phase ends before it starts.
export function phaseWeeks({
  calendarStart,
  start,
  target,
}: PhaseDates): { first: number; last: number } | undefined {
  if (!calendarStart || !start || !target || target <= start) {
    return undefined
  }

  const weekOf = (day: string) =>
    Math.floor(daysBetween(calendarStart, day) / WEEK) + 1

  return { first: weekOf(start), last: weekOf(plus(target, -1)) }
}

// "Weeks 1–2", or "Week 3" inside one.
export function weeksText(dates: PhaseDates): string | undefined {
  const weeks = phaseWeeks(dates)

  if (!weeks) {
    return undefined
  }

  const { first, last } = weeks

  return first === last ? `Week ${first}` : `Weeks ${first}–${last}`
}

type TypedCalendar = {
  // Empty while none is picked, as each target date is.
  startDate: string
  // By the phase's number.
  dates: Readonly<Record<string, string>>
}

// The field is "startDate", or "P2" for a phase's target date.
export type DateError = { field: string; message: string }

export const startsTooLate = (startDate: string, defence: string) =>
  startDate !== "" && startDate >= defence

// What is wrong with a calendar that is to be proposed: a date that is missing,
// or that does not follow the one before. The server refuses them, and the
// editor drops one as soon as it is corrected.
export function dateErrors(
  { startDate, dates }: TypedCalendar,
  { defence, numbers }: { defence: string; numbers: readonly number[] }
): DateError[] {
  const errors: DateError[] = []

  const refuse = (field: string, message: string) =>
    errors.push({ field, message })

  if (startDate === "") {
    refuse("startDate", "Pick the start date.")
  } else if (startsTooLate(startDate, defence)) {
    refuse(
      "startDate",
      `The start date must be before the defence on ${shownDay(defence)}.`
    )
  }

  numbers.forEach((number, index) => {
    const before = numbers[index - 1]
    const target = dates[number]
    const start = before === undefined ? startDate : dates[before]

    if (!target) {
      refuse(`P${number}`, `Pick a target date for P${number}.`)
    } else if (start && target <= start) {
      refuse(
        `P${number}`,
        `P${number} must end after ${before === undefined ? "the start date" : `P${before}`}.`
      )
    }
  })

  return errors
}

export type DatedPhase = {
  number: number
  // Empty while the leader has picked none.
  target: string
}

// Each phase with the day it starts: the start date, then the target date of
// the phase before.
export function withStarts<Row extends DatedPhase>(
  start: string,
  phases: readonly Row[]
): (Row & { start: string })[] {
  return phases.map((phase, index) => ({
    ...phase,
    start: phases[index - 1]?.target ?? start,
  }))
}

// What does not fit, with the number of the phase whose date it is about, or none for the
// semester as a whole. The leader may propose the calendar all the same.
export type CalendarWarning = { phase?: number; message: string }

export function calendarWarnings({
  start,
  defence,
  weeks,
  phases,
}: {
  start: string
  defence: string
  weeks: number
  phases: readonly DatedPhase[]
}): CalendarWarning[] {
  if (!start) {
    return []
  }

  const warnings: CalendarWarning[] = []
  const semesterEnd = plus(start, weeks * WEEK)

  if (semesterEnd > defence) {
    warnings.push({
      message: `The ${weeks} weeks end on ${shownDay(semesterEnd)}, after the defence on ${shownDay(defence)}.`,
    })
  }

  for (const phase of withStarts(start, phases)) {
    if (
      phase.start &&
      phase.target &&
      daysBetween(phase.start, phase.target) < WEEK
    ) {
      warnings.push({
        phase: phase.number,
        message: `P${phase.number} has less than a week.`,
      })
    }
  }

  const last = phases.at(-1)

  if (last?.target && last.target > defence) {
    warnings.push({
      phase: last.number,
      message: "The last phase ends after the defence.",
    })
  }

  return warnings
}
