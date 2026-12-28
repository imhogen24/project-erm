import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import {
  boundaryColumns,
  boundaryRows,
  CONFIRMED,
  HIGH,
  issueColumns,
  observationColumns,
  sipocColumns,
  stakeholderColumns,
} from "@/workbooks/03A/columns"
import { YES, type ColumnInput } from "@/workbooks/process-parts"

// What is counted on the screens of 03A: on the page as it is typed, and by the
// checks of its gate on the saved answers.

const text = z.string().trim().catch("")

const day = z.iso.date()

const today = () => new Date().toISOString().slice(0, 10)

const minutes = z.number().min(0)

// The IDs a column that picks rows of other screens may hold now, by its key.
export type Pickable = Readonly<Record<string, ReadonlySet<string>>>

function isAnswered(
  column: ColumnInput,
  cell: JsonValue | undefined,
  pickable: Pickable
): boolean {
  // Every number on these screens is a time.
  if (column.type === "number") {
    return minutes.safeParse(cell).success
  }

  const value = text.parse(cell)

  if (value === "") {
    return false
  }

  if (column.type === "select") {
    const picks = column.multiple ? picksOf(value) : [value]
    const offered = pickable[column.key] ?? new Set(column.options)

    return picks.length > 0 && picks.every((pick) => offered.has(pick))
  }

  if (column.type === "date") {
    return (
      day.safeParse(value).success && !(column.notFuture && value > today())
    )
  }

  return true
}

// Whether a row counts: every required cell in it holds a valid answer. An
// unfinished row is left out of every number.
export const isFinished = (
  columns: readonly ColumnInput[],
  row: JsonObject,
  pickable: Pickable = {}
): boolean =>
  columns.every(
    (column) =>
      !column.required || isAnswered(column, row[column.key], pickable)
  )

// How many rows of a table are finished and say so, out of all its rows, and the
// IDs of the others.
export type Tally = { done: number; all: number; open: string[] }

const tallyOf = (
  rows: readonly JsonObject[],
  columns: readonly ColumnInput[],
  column: string,
  answer: string
): Tally => {
  const open = rows.filter(
    (row) => row[column] !== answer || !isFinished(columns, row)
  )

  return {
    done: rows.length - open.length,
    all: rows.length,
    open: open.map(({ id }) => text.parse(id)),
  }
}

export function scopeTallies(payload: JsonObject | undefined) {
  const saved = tableOf(payload, "boundaries")

  return {
    // Its four rows are there before anything is saved.
    boundaries: tallyOf(
      boundaryRows.map((fixed, index) => ({ ...saved[index], ...fixed })),
      boundaryColumns,
      "status",
      CONFIRMED
    ),
    stakeholders: tallyOf(
      tableOf(payload, "stakeholders"),
      stakeholderColumns,
      "interviewed",
      YES
    ),
    stages: tallyOf(tableOf(payload, "sipoc"), sipocColumns, "verified", YES),
  }
}

export function gembaCounts(payload: JsonObject | undefined) {
  const observations = tableOf(payload, "observations").filter((row) =>
    isFinished(observationColumns, row)
  )

  const issues = tableOf(payload, "issues").filter((row) =>
    isFinished(issueColumns, row)
  )

  return {
    observations: observations.length,
    deviations: observations.filter(({ differs }) => differs === YES).length,
    issues: issues.length,
    highSeverity: issues.filter(({ severity }) => severity === HIGH).length,
  }
}

// "1 step" or "5 steps".
export const counted = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`

// "4 of 5".
export const outOf = ({ done, all }: Tally) => `${done} of ${all}`

export function scopeTotals(payload: JsonObject): JsonObject {
  const { boundaries, stakeholders, stages } = scopeTallies(payload)

  return {
    boundariesConfirmed: outOf(boundaries),
    stakeholdersInterviewed: outOf(stakeholders),
    stagesVerified: outOf(stages),
  }
}

export function gembaTotals(payload: JsonObject): JsonObject {
  const counts = gembaCounts(payload)

  return {
    observationCount: String(counts.observations),
    deviationCount: String(counts.deviations),
    issueCount: String(counts.issues),
    highSeverityCount: String(counts.highSeverity),
  }
}
