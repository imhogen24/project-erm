import { z } from "zod"

import type { JsonObject } from "@/db/schema"

import { IN_PROCESS_QC, NO, QC_CLEARED, YES } from "./routing-traveler"

export { IN_PROCESS_QC }

export const PASS = "PASS"

export const FAIL = "FAIL"

export const REWORK = "REWORK"

export const pointStatuses = [PASS, FAIL, REWORK]

// What the batch's list shows once an inspection locks.
export const CLEARED = "Cleared"

export const HELD = "Held"

// The sheet's four starting inspection points, which the Workshop
// Supervisor may change, add to or remove.
export const startingPoints = [
  "Overall Frame Length",
  "Diagonal Squareness",
  "Weld Quality (Visual)",
  "Hole Alignments",
]

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().trim().catch("")

// A rule the QA Officer's answers break, as the form names it.
export type QcProblem = { field: string; message: string }

// What stops the QA Officer clearing the batch, read from their 2.0 rows
// (`results`): a point marked FAIL, or a
// point marked REWORK with no rework recorded in 3.0 and its corrective
// action written. Holding it (4.0 No) is always allowed.
export function qcProblems(payload: JsonObject): QcProblem[] {
  if (payload[QC_CLEARED] !== YES) {
    return []
  }

  const statuses = rows
    .parse(payload.results)
    .map((row) => text.parse(row.status))

  if (statuses.includes(FAIL)) {
    return [
      {
        field: QC_CLEARED,
        message: "A point marked FAIL holds the batch: answer No",
      },
    ]
  }

  const reworked =
    payload.rework === YES && text.parse(payload.correctiveAction) !== ""

  return statuses.includes(REWORK) && !reworked
    ? [
        {
          field: QC_CLEARED,
          message:
            "A point marked REWORK clears only with the rework and its corrective action in 3.0",
        },
      ]
    : []
}

// What the list shows for a locked inspection.
export function resultOf(payload: JsonObject): string {
  return payload[QC_CLEARED] === YES ? CLEARED : HELD
}

export { NO, YES }
