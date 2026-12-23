import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P4.1b, the morphological matrix of the evoked functions, the P4 tool of
// Workbook 5 that follows P4.1a.
export const EVOKED_MORPHOLOGICAL_MATRIX = "P4.1b"

const evokedFunctions = z
  .object({
    evokedFunctions: z
      .array(
        z.object({ name: z.string().trim().catch("") }).catch({ name: "" })
      )
      .catch([]),
  })
  .catch({ evokedFunctions: [] })

// One row per evoked function on the project's locked P3b.2, in EFID order,
// with its name; the EFID is the row's number. Each row starts on one empty
// option for the AE to fill in.
export async function evokedMatrixRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { evokedFunctions: rows } = evokedFunctions.parse(
    await lockedPayload(database, projectId, "P3b.2")
  )

  return rows.map((row) => ({ name: row.name, options: [{}] }))
}

// Where P4.1b starts before the AE saves anything: one row per P3b.2 evoked
// function.
export async function evokedMatrixStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await evokedMatrixRows(database, projectId)

  return rows.length > 0 ? { matrix: rows } : {}
}
