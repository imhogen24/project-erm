import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import type { LimitsNow } from "@/lib/project-limits"

import { withPickedScreens } from "./picked-screens"
import {
  boundaries,
  gaps,
  problems,
  stakeholders,
  type RegisterTable,
} from "./tables"

// Which rows of the tables of 04A are finished, and which of those are settled, on
// the page as they are typed and in the checks on what is saved.

const text = z.string().catch("")

export type RowState = { id: string; isFinished: boolean; isSettled: boolean }

type Records = GateWork["records"]

// `records` holds the other screens of the phase, for a table that picks their rows
// or traces to them.
export function rowStates(
  { field, settledWhen, traced, wrongIn }: RegisterTable,
  payload: JsonObject | undefined,
  records: Records = {}
): RowState[] {
  const finished = finishedRows(withPickedScreens(field, records), payload)
  const traces = traced?.(payload, records)

  return tableOf(payload, field.key).map((row, index) => {
    const isFinished = finished[index]! && !wrongIn?.(row)

    return {
      id: text.parse(row.id),
      isFinished,
      isSettled:
        isFinished &&
        (traces?.[index] ?? true) &&
        Object.entries(settledWhen).every(
          ([column, answer]) => row[column] === answer
        ),
    }
  })
}

// "4 of 5": the settled rows of all rows.
export function settledCount(
  table: RegisterTable,
  payload: JsonObject | undefined,
  records?: Records
): string {
  const states = rowStates(table, payload, records)

  return `${states.filter(({ isSettled }) => isSettled).length} of ${states.length}`
}

// The counts under the tables of a screen.
export const totalsOf =
  (...tables: RegisterTable[]) =>
  (payload: JsonObject, records?: Records): JsonObject =>
    Object.fromEntries(
      tables.map((table) => [
        table.count.key,
        settledCount(table, payload, records),
      ])
    )

export const problemTotals = (payload: JsonObject) =>
  totalsOf(problems, gaps)(payload)

export const contextTotals = (payload: JsonObject) =>
  totalsOf(stakeholders, boundaries)(payload)

// The fewest rows a table may have, with the project's limits as given.
export const leastOf = (
  { least, limit }: RegisterTable,
  limits: LimitsNow
): number => (limit ? limits[limit] : null) ?? least
