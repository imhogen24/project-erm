import { countBetween } from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { phaseWeeks, withStarts } from "@/lib/project-calendar"
import { cycles } from "@/workbooks/02A/fixed-rows"

// The sums and rules of the Cycle Execution Plan, on the page as it is typed
// and on the server.

// A number as it is saved, or nothing while the cell is empty.
const number = z.number().optional().catch(undefined)

const cycleRows = z
  .array(
    z
      .object({
        startWeek: number,
        endWeek: number,
        hours: number,
        leadRole: z.string().catch(""),
      })
      .catch({
        startWeek: undefined,
        endWeek: undefined,
        hours: undefined,
        leadRole: "",
      })
  )
  .catch([])

const rowsOf = (payload: JsonObject | undefined) =>
  cycleRows.parse(payload?.cycles)

const text = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? "" : String(value)

const known = (values: (number | undefined)[]) =>
  values.filter((value) => value !== undefined)

// What the plan has for a phase of the route, by its number: "CATK1: 24 h", or
// "CATK4, with P5: 44 h" for a cycle that holds two phases. Nothing without hours.
export function plannedHours(
  payload: JsonObject | undefined,
  phase: number
): string | undefined {
  const at = cycles.findIndex(({ phases }) => phases.some((of) => of === phase))
  const planned = cycles[at]
  const hours = rowsOf(payload)[at]?.hours

  if (!planned || hours === undefined) {
    return undefined
  }

  const [name] = planned.cycle.split(" ")
  const others = planned.phases.filter((of) => of !== phase)

  return `${[name, ...others.map((of) => `with P${of}`)].join(", ")}: ${hours} h`
}

// The totals under the table, each empty while nothing it is made of is typed.
export function planTotals(payload: JsonObject) {
  const rows = rowsOf(payload)
  const starts = known(rows.map(({ startWeek }) => startWeek))
  const ends = known(rows.map(({ endWeek }) => endWeek))
  const hours = known(rows.map((row) => row.hours))
  const first = starts.length > 0 ? Math.min(...starts) : undefined
  const last = ends.length > 0 ? Math.max(...ends) : undefined

  // As its Duration is, while a cycle ends before it starts.
  const isBackwards = rows.some(
    ({ startWeek, endWeek }) =>
      startWeek !== undefined && endWeek !== undefined && endWeek < startWeek
  )

  const sum = hours.reduce((total, each) => total + each, 0)

  return {
    firstWeek: text(first),
    lastWeek: text(last),
    totalWeeks: isBackwards ? "" : text(countBetween(first, last)),
    // Without what adding decimals leaves behind.
    totalHours: hours.length > 0 ? text(Math.round(sum * 100) / 100) : "",
  }
}

const isWeek = (value: number) => Number.isInteger(value) && value >= 1

const shortName = (row: number) => cycles[row]?.cycle.split(" ")[0] ?? ""

// What is wrong with the weeks. A week that is missing is the required cell's to
// report. A cycle may start in the week the one above it ends, because a phase
// can end in the middle of a week.
export function weekProblems(payload: JsonObject): FieldError[] {
  const rows = rowsOf(payload)

  return rows.flatMap((row, index) => {
    const { startWeek, endWeek } = row
    const endAbove = rows[index - 1]?.endWeek
    const found: FieldError[] = []

    const refuse = (column: "startWeek" | "endWeek", message: string) =>
      found.push({ field: "cycles", row: index, column, message })

    if (startWeek !== undefined && !isWeek(startWeek)) {
      refuse("startWeek", "Enter a whole number from 1.")
    } else if (
      startWeek !== undefined &&
      endAbove !== undefined &&
      startWeek < endAbove
    ) {
      refuse(
        "startWeek",
        `${shortName(index)} cannot start before ${shortName(index - 1)} ends.`
      )
    }

    if (endWeek !== undefined && !isWeek(endWeek)) {
      refuse("endWeek", "Enter a whole number from 1.")
    } else if (
      startWeek !== undefined &&
      endWeek !== undefined &&
      endWeek < startWeek
    ) {
      refuse("endWeek", "The end week cannot be before the start week.")
    }

    return found
  })
}

// The names of the cycles that are not planned yet: a cell is empty, or its
// weeks are wrong.
export function unplannedCycles(payload: JsonObject | undefined): string[] {
  const rows = rowsOf(payload)
  const wrong = new Set(weekProblems(payload ?? {}).map(({ row }) => row))

  return cycles.flatMap(({ cycle }, index) => {
    const row = rows[index]

    return row?.startWeek !== undefined &&
      row.endWeek !== undefined &&
      row.hours !== undefined &&
      row.leadRole.trim() !== "" &&
      !wrong.has(index)
      ? []
      : [cycle]
  })
}

// The weeks a new plan starts with: for each cycle, the first week of its first
// phase and the last week of its last, as the agreed calendar has them.
export function startingCycles({
  startDate,
  dates,
}: {
  startDate: string
  // By the phase's number.
  dates: Readonly<Record<string, string>>
}): { startWeek?: number; endWeek?: number }[] {
  const phases = withStarts(
    startDate,
    cycles
      .flatMap((cycle) => cycle.phases)
      .map((phase) => ({ number: phase, target: dates[phase] ?? "" }))
  )

  const weeksOf = (phase: number | undefined) => {
    const dated = phases.find((each) => each.number === phase)

    return dated && phaseWeeks({ calendarStart: startDate, ...dated })
  }

  return cycles.map((cycle) => {
    const first = weeksOf(cycle.phases.at(0))?.first
    const last = weeksOf(cycle.phases.at(-1))?.last

    return {
      ...(first !== undefined && { startWeek: first }),
      ...(last !== undefined && { endWeek: last }),
    }
  })
}
