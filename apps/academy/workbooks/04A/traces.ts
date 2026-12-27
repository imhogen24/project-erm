import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import { PROBLEM_FILTER } from "@/lib/tool-id"

// How the rows of P1.3 lead back to the problems of P1.1: a question answers
// objectives, and an objective answers problems.

const text = z.string().catch("")

const idOf = (row: JsonObject) => text.parse(row.id)

const picks = (row: JsonObject, column: string) =>
  picksOf(text.parse(row[column]))

const problemsNow = (records: GateWork["records"]) =>
  new Set(
    tableOf(records[PROBLEM_FILTER], "problems")
      .map(idOf)
      .filter((id) => id !== "")
  )

// For each objective, whether it names a problem and all it names are still there.
export function tracedObjectives(
  payload: JsonObject | undefined,
  records: GateWork["records"]
): boolean[] {
  const known = problemsNow(records)

  return tableOf(payload, "objectives").map((row) => {
    const named = picks(row, "problems")

    return named.length > 0 && named.every((id) => known.has(id))
  })
}

// For each question, the problems of its objectives that are still there: each once,
// in the order of their IDs.
export function problemsOfQuestions(
  payload: JsonObject | undefined,
  records: GateWork["records"]
): string[][] {
  const known = problemsNow(records)

  const problemsOf = new Map(
    tableOf(payload, "objectives").map((row) => [
      idOf(row),
      picks(row, "problems").filter((id) => known.has(id)),
    ])
  )

  return tableOf(payload, "questions").map((row) =>
    [
      ...new Set(
        picks(row, "objectives").flatMap((id) => problemsOf.get(id) ?? [])
      ),
      // PRB-100 comes after PRB-99.
    ].toSorted((one, other) =>
      one.localeCompare(other, "en", { numeric: true })
    )
  )
}
