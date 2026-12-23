import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P4.1a, the morphological matrix of the main functions, the first P4 tool
// of Workbook 5.
export const MORPHOLOGICAL_MATRIX = "P4.1a"

const functions = z
  .object({
    functions: z
      .array(
        z.object({ name: z.string().trim().catch("") }).catch({ name: "" })
      )
      .catch([]),
  })
  .catch({ functions: [] })

// One row per function on the project's locked P3b.1, in FID order, with
// its name; the FID is the row's number. Each row starts on one empty
// option for the AE to fill in.
export async function matrixRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { functions: rows } = functions.parse(
    await lockedPayload(database, projectId, "P3b.1")
  )

  return rows.map((row) => ({ name: row.name, options: [{}] }))
}

// Where P4.1a starts before the AE saves anything: one row per P3b.1
// function.
export async function matrixStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await matrixRows(database, projectId)

  return rows.length > 0 ? { matrix: rows } : {}
}
