import type { JsonObject } from "@imhogen/engine/db/schema"
import { differenceText } from "@imhogen/engine/fields/computed-columns"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO } from "@/lib/calculations"
import { rounded } from "@/lib/project-limits"

// The hours a team estimated and really worked, on the closing screen of every last phase
// (02G-P7.3, 03H-P8.3). Each gives its own rows, and by how much of the estimate the
// total may differ.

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

function percentText(hours: ComparedHours) {
  const shown = Number(percentOf(hours).toFixed(1))

  return shown === 0 ? "0%" : `${shown > 0 ? "+" : ""}${shown.toFixed(1)}%`
}

// Actual less estimated, "+1.5" and "+12.5%", each "-" while one of the two is missing.
export const varianceOf = (hours: Hours) =>
  isCompared(hours)
    ? {
        variance: differenceText(hours.actual, hours.estimated, true),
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

// Of the rows that count. The total compares only once each of them has both numbers.
export function totalsOfHours(rows: readonly Hours[], most: number) {
  const hours = {
    estimated: sumOf(rows.map(({ estimated }) => estimated)),
    actual: sumOf(rows.map(({ actual }) => actual)),
  }

  const isWhole = rows.every(isCompared) && isCompared(hours)
  const { variance, variancePercent } = varianceOf(isWhole ? hours : {})

  return {
    estimatedHours: hours.estimated?.toString() ?? "",
    actualHours: hours.actual?.toString() ?? "",
    varianceHours: isWhole ? `${variance} h` : NOTHING,
    variancePercent,
    estimate: isWhole ? estimateWithin(hours, most) : NOTHING,
  }
}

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
