import type { JsonObject } from "@imhogen/engine/db/schema"
import { rowFilledText } from "@imhogen/engine/fields/computed-columns"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { BETWEEN } from "@/lib/spec-lists"
import {
  COMPLETE,
  completeRule,
  OPEN,
  targetCells,
  VERIFIED,
} from "@/workbooks/02A/fixed-rows"

// The sums and rules of the requirements and of the design specification, on the
// page as they are typed and on the server.

const targetColumns = Object.entries(targetCells).map(([key, usedWhen]) => ({
  key,
  usedWhen,
}))

// What Complete? says of a specification, as its table shows it.
export const isComplete = (row: JsonObject) =>
  rowFilledText(completeRule, row, targetColumns) === COMPLETE

const countOf = (rows: readonly JsonObject[], column: string, value: string) =>
  String(rows.filter((row) => row[column] === value).length)

const priorityCounts = (rows: readonly JsonObject[]) => ({
  fixedCount: countOf(rows, "priority", "F"),
  strongCount: countOf(rows, "priority", "S"),
  wishCount: countOf(rows, "priority", "W"),
})

export function requirementTotals(payload: JsonObject): JsonObject {
  const rows = tableOf(payload, "requirements")

  return {
    requirementCount: String(rows.length),
    ...priorityCounts(rows),
    verifiedCount: countOf(rows, "status", VERIFIED),
  }
}

export function specificationTotals(payload: JsonObject): JsonObject {
  const rows = tableOf(payload, "specifications")

  return {
    specificationCount: String(rows.length),
    ...priorityCounts(rows),
    gapCount: String(rows.filter((row) => !isComplete(row)).length),
    openConflictCount: countOf(tableOf(payload, "conflicts"), "status", OPEN),
  }
}

const number = z.number().optional().catch(undefined)

const text = z.string().catch("")

// What is wrong beyond the cells' own rules. A cell that is still empty is the
// required cell's to report.
export function specificationProblems(payload: JsonObject): FieldError[] {
  const upside = tableOf(payload, "specifications").flatMap(
    (row, index): FieldError[] => {
      const target = number.parse(row.target)
      const upTo = number.parse(row.upTo)

      return row.comparison === BETWEEN &&
        target !== undefined &&
        upTo !== undefined &&
        upTo <= target
        ? [
            {
              field: "specifications",
              row: index,
              column: "upTo",
              message: "The upper value must be above the target value.",
            },
          ]
        : []
    }
  )

  const alone = tableOf(payload, "conflicts").flatMap(
    (row, index): FieldError[] =>
      picksOf(text.parse(row.specs)).length === 1
        ? [
            {
              field: "conflicts",
              row: index,
              column: "specs",
              message: "Pick at least two.",
            },
          ]
        : []
  )

  return [...upside, ...alone]
}
