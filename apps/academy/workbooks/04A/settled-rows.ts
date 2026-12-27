import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import type { LimitsNow } from "@/lib/project-limits"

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

export function rowStates(
  { field, settledWhen }: RegisterTable,
  payload: JsonObject | undefined
): RowState[] {
  const finished = finishedRows(field, payload)

  return tableOf(payload, field.key).map((row, index) => {
    const isFinished = finished[index]!

    return {
      id: text.parse(row.id),
      isFinished,
      isSettled:
        isFinished &&
        Object.entries(settledWhen).every(
          ([column, answer]) => row[column] === answer
        ),
    }
  })
}

// "4 of 5": the settled rows of all rows.
export function settledCount(
  table: RegisterTable,
  payload: JsonObject | undefined
): string {
  const states = rowStates(table, payload)

  return `${states.filter(({ isSettled }) => isSettled).length} of ${states.length}`
}

const totalsOf =
  (...tables: RegisterTable[]) =>
  (payload: JsonObject): JsonObject =>
    Object.fromEntries(
      tables.map((table) => [table.count.key, settledCount(table, payload)])
    )

export const problemTotals = totalsOf(problems, gaps)

export const contextTotals = totalsOf(stakeholders, boundaries)

// The fewest rows a table may have, with the project's limits as given.
export const leastOf = (
  { least, limit }: RegisterTable,
  limits: LimitsNow
): number => (limit ? limits[limit] : null) ?? least
