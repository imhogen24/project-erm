import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO } from "@/lib/calculations"
import { rounded } from "@/lib/project-limits"

// The hours a team estimated and really worked, on the closing screen of every last phase
// (02G-P7.3, 03H-P8.3, 04H-P8.3). Each gives its own rows, and the first two by how much
// of the estimate the total may differ.

const NOTHING = "-"

const number = z.number().optional().catch(undefined)

const aboveZero = z.number().positive().optional().catch(undefined)

export type Hours = { estimated?: number; actual?: number }

export type ComparedHours = { estimated: number; actual: number }

export const isCompared = (hours: Hours): hours is ComparedHours =>
  hours.estimated !== undefined && hours.actual !== undefined

// Those of one row, without a number that is not above 0.
export const hoursIn = (row: JsonObject | undefined): Hours => ({
  estimated: aboveZero.parse(row?.estimated),
  actual: aboveZero.parse(row?.actual),
})

const percentOf = ({ estimated, actual }: ComparedHours) =>
  rounded(((actual - estimated) / estimated) * 100)

// Half a step goes away from zero, whichever its sign.
const roundedTo = (value: number, decimals: number) =>
  (Math.sign(value) * Math.round(rounded(Math.abs(value) * 10 ** decimals))) /
  10 ** decimals

const signed = (value: number, text: string) =>
  value === 0 ? "0" : `${value > 0 ? "+" : ""}${text}`

function percentText(hours: ComparedHours) {
  const shown = roundedTo(percentOf(hours), 1)

  return `${signed(shown, shown.toFixed(1))}%`
}

function differenceOf({ estimated, actual }: ComparedHours) {
  const shown = roundedTo(actual - estimated, 2)

  return signed(shown, String(shown))
}

// Actual less estimated, "+1.5" and "+12.5%", each "-" while one of the two is missing.
export const varianceOf = (hours: Hours) =>
  isCompared(hours)
    ? {
        variance: differenceOf(hours),
        variancePercent: percentText(hours),
      }
    : { variance: NOTHING, variancePercent: NOTHING }

export const withinText = (most: number) => `Within ${most}%`

export const overText = (most: number) => `Over ${most}%: review the effort`

// For information. It stops nothing.
export const estimateWithin = (hours: ComparedHours, most: number) =>
  Math.abs(percentOf(hours)) <= most ? withinText(most) : overText(most)

const sumOf = (values: (number | undefined)[]) => {
  const known = values.filter((value) => value !== undefined)

  return known.length === 0
    ? undefined
    : rounded(known.reduce((total, each) => total + each, 0))
}

function hoursOf(rows: readonly Hours[]) {
  const hours = {
    estimated: sumOf(rows.map(({ estimated }) => estimated)),
    actual: sumOf(rows.map(({ actual }) => actual)),
  }

  return { hours, isWhole: rows.every(isCompared) && isCompared(hours) }
}

// Of the rows that count. The total compares only once each of them has both numbers.
export function sumsOfHours(rows: readonly Hours[]) {
  const { hours, isWhole } = hoursOf(rows)
  const { variance, variancePercent } = varianceOf(isWhole ? hours : {})

  return {
    estimatedHours: hours.estimated?.toString() ?? "",
    actualHours: hours.actual?.toString() ?? "",
    varianceHours: isWhole ? `${variance} h` : NOTHING,
    variancePercent,
  }
}

// The same with whether the total is within `most` percent of the estimate.
export function totalsOfHours(rows: readonly Hours[], most: number) {
  const { hours, isWhole } = hoursOf(rows)

  return {
    ...sumsOfHours(rows),
    estimate:
      isWhole && isCompared(hours) ? estimateWithin(hours, most) : NOTHING,
  }
}

// A total shows two decimals at most, as the variances do.
export const shownHours = (hours: string) =>
  hours === "" ? "" : String(roundedTo(Number(hours), 2))

// The numbers of one row that are not above 0.
export const hoursProblems = (
  cells: JsonObject,
  at: { field: string; row: number }
): FieldError[] =>
  ["estimated", "actual"].flatMap((column) => {
    const typed = number.parse(cells[column])

    return typed === undefined || typed > 0
      ? []
      : [{ ...at, column, message: ABOVE_ZERO }]
  })
