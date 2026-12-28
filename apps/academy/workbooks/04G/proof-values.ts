import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf } from "@/lib/gate"

import { settledCount, YES } from "../settled-tables"
import { boundaries, criteria, LOCKED, wrongInCriterion } from "./proof-tables"

// What the app works out on P7.1 and what is wrong in it, as it is typed.

export const proofValues = (payload: JsonObject): JsonObject => ({
  // As in the sheet, creep has a count of its own beside this one.
  [boundaries.count.key]: settledCount(
    { ...boundaries, settledWhen: { status: LOCKED } },
    payload
  ),
  creepFlags: String(
    tableOf(payload, boundaries.field.key).filter(({ creep }) => creep === YES)
      .length
  ),
  [criteria.count.key]: settledCount(criteria, payload),
})

export const proofProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, criteria.field.key).flatMap((each, row) => {
    const wrong = wrongInCriterion(each)

    return wrong ? [{ field: criteria.field.key, row, ...wrong }] : []
  })
