import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@/server/audit/audit"
import { lockedPayload } from "@/server/handoff/handoff"

type Reader = Pick<Transaction, "select">

// P4.2a, the concept synthesis of the main functions, Workbook 5 Tier 1.
export const CONCEPT_SYNTHESIS = "P4.2a"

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
// its name; the FID is the row's number. The grid starts with Concept A.
export async function conceptSynthesisRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { functions: rows } = functions.parse(
    await lockedPayload(database, projectId, "P3b.1")
  )

  return rows.map((row) => ({ name: row.name }))
}

// Where P4.2a starts before the AE saves anything: one row per P3b.1
// function and Concept A with no picks.
export async function conceptSynthesisStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await conceptSynthesisRows(database, projectId)

  if (rows.length === 0) return {}

  return {
    synthesis: {
      rows,
      concepts: [{ cells: rows.map(() => ({})) }],
      remarks: rows.map(() => ""),
    },
  }
}
