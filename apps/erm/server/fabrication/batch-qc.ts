import { and, desc, eq, sql } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import {
  COATING,
  IN_PROCESS_QC,
  NO,
  QC_BATCH,
  QC_CLEARED,
  YES,
} from "@/lib/routing-traveler"
import type { Transaction } from "@imhogen/engine/audit"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const answers = z
  .object({
    batchName: z.string().optional().catch(undefined),
    qcRequired: z.string().optional().catch(undefined),
    qcAttached: z.string().optional().catch(undefined),
  })
  .catch({})

// What QC says of a batch: its latest locked D8.5 cleared it to proceed,
// held it, or it has none yet. D8.4 and D8.6 read it.
export async function batchResult(
  database: Reader,
  projectId: string,
  batch: string
): Promise<"cleared" | "held" | undefined> {
  const [latest] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, IN_PROCESS_QC),
        eq(toolRecords.state, "locked"),
        sql`${toolRecords.payload}->>${QC_BATCH} = ${batch}`
      )
    )
    .orderBy(desc(toolRecords.lockedAt), desc(toolRecords.cycle))
    .limit(1)

  if (!latest) {
    return undefined
  }

  return latest.payload[QC_CLEARED] === YES ? "cleared" : "held"
}

// Why a stage of D8.4 cannot be signed off yet on its answers alone: the
// coat (stage 6) waits, while the batch needs a QC check first, for 3.0's
// second answer to say the check is signed and attached.
export function coatingHeld(
  payload: JsonObject,
  row: number
): string | undefined {
  const { qcRequired, qcAttached } = answers.parse(payload)

  return row === COATING && qcRequired === YES && qcAttached !== YES
    ? "The coat waits for a D8.5 that clears the batch"
    : undefined
}

// Refuses the coat's sign-off on a batch that needs a QC check no locked
// D8.5 has cleared, whatever 3.0 says.
export async function coatingClearedError(
  database: Reader,
  projectId: string,
  payload: JsonObject,
  row: number
): Promise<string | undefined> {
  const { batchName, qcRequired } = answers.parse(payload)

  if (row !== COATING || qcRequired !== YES) {
    return undefined
  }

  return (await batchResult(database, projectId, batchName ?? "")) === "cleared"
    ? undefined
    : "No locked D8.5 has cleared this batch yet"
}

// What submitting D8.4 refuses beyond its own answers: a batch its latest
// D8.5 holds (the sheet's hard stop), and a QC log said to be attached that
// no locked D8.5 backs.
export async function routingTravelerOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const { batchName, qcRequired, qcAttached } = answers.parse(payload)
  const result = await batchResult(database, projectId, batchName ?? "")

  const errors: FieldError[] = [
    ...(result === "held"
      ? [
          {
            field: "qcRequired",
            message:
              "The latest D8.5 holds this batch: a later inspection must clear it",
          },
        ]
      : []),
    ...(qcRequired === YES && qcAttached === YES && result !== "cleared"
      ? [
          {
            field: "qcAttached",
            message: "No locked D8.5 has cleared this batch yet",
          },
        ]
      : []),
    ...(qcRequired === YES && qcAttached === NO
      ? [
          {
            field: "qcAttached",
            message: "Attach a D8.5 that clears the batch",
          },
        ]
      : []),
  ]

  return { values: {}, errors }
}
