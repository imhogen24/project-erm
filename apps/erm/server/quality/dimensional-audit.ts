import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { DIMENSIONAL_AUDIT, FAIL, YES } from "@/lib/dimensional-audit"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { FieldError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"

type Reader = Pick<Transaction, "select">

const answers = z
  .object({
    dimensions: z
      .array(z.object({ status: z.string().catch("") }).catch({ status: "" }))
      .catch([]),
    withinTolerance: z.string().optional().catch(undefined),
    qaSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({ dimensions: [] })

// Where Run 1 of D9.3 starts: the project's QA Officer.
export async function dimensionalAuditStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  return { qaOfficer: await holderOf(database, projectId, "QA") }
}

// A submitted run keeps each line's variance as the QA saw it, and is
// refused while 3.0 says every dimension is within tolerance with a line
// FAIL.
export function dimensionalAuditOnSubmit(payload: JsonObject) {
  const { dimensions, withinTolerance } = answers.parse(payload)

  const fields = tools.getTool(DIMENSIONAL_AUDIT)?.fields ?? []

  const errors: FieldError[] =
    withinTolerance === YES && dimensions.some((line) => line.status === FAIL)
      ? [
          {
            field: "withinTolerance",
            message: "A dimension is FAIL: answer No",
          },
        ]
      : []

  return { values: computedCells(fields, payload, "stored"), errors }
}

// What D9.3 shows that the system fills: the day the QA Officer signed.
export function dimensionalAuditValues(payload: JsonObject): JsonObject {
  const signedOn = answers.parse(payload).qaSignature?.signedAt.slice(0, 10)

  return signedOn ? { signedDate: signedOn } : {}
}
