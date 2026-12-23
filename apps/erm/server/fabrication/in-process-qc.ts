import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { IN_PROCESS_QC, startingPoints } from "@/lib/in-process-qc"
import { ownRows } from "@imhogen/engine/records/review"

const signature = z
  .object({ qaSignature: z.object({ signedAt: z.string() }).optional() })
  .catch({})

// Where a new D8.5 starts: today as its Inspection Date, and the sheet's
// four inspection points, each to be given its tolerance.
export function inProcessQcStart(today = new Date()): JsonObject {
  return {
    inspectionDate: today.toISOString().slice(0, 10),
    points: startingPoints.map((parameter) => ({ parameter })),
  }
}

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().catch("")

// What D8.5 shows that the system fills: each QA row with the point it
// checks, row for row with the Workshop Supervisor's, and the day the QA
// Officer signed.
export function inProcessQcValues(payload: JsonObject): JsonObject {
  const signedOn = signature.parse(payload).qaSignature?.signedAt?.slice(0, 10)

  const asked = rows.parse(payload.points)

  const results = rows
    .parse(ownRows(IN_PROCESS_QC, payload).results)
    .map((row, index) => ({
      ...row,
      parameter: text.parse(asked[index]?.parameter),
    }))

  const shown: JsonObject = { results }

  if (signedOn) {
    shown.signedDate = signedOn
  }

  return shown
}
