import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { describedOption } from "@imhogen/engine/fields/multi-pick"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P3b.2, the evoked function structure, the second tool of Workbook 5's
// P3b folder.
export const EVOKED_FUNCTIONS = "P3b.2"

const functions = z
  .object({
    functions: z
      .array(
        z
          .object({
            name: z.string().trim().catch(""),
            evokedFunction: z.string().trim().catch(""),
            evokedDescription: z.string().trim().catch(""),
          })
          .catch({ name: "", evokedFunction: "", evokedDescription: "" })
      )
      .catch([]),
  })
  .catch({ functions: [] })

// One row per function on the project's locked P3b.1 that names an evoked
// function, in FID order: its Evoked Function Name and Operators
// Description from P3b.1's Evoked Functions and Evoked Function
// Description, and its Linked FID on that function, such as "9: Feed Meat".
export async function evokedFunctionRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { functions: rows } = functions.parse(
    await lockedPayload(database, projectId, "P3b.1")
  )

  return rows.flatMap((row, index) =>
    row.evokedFunction === ""
      ? []
      : [
          {
            name: row.evokedFunction,
            operatorsDescription: row.evokedDescription,
            linkedFid: describedOption(String(index + 1), row.name),
          },
        ]
  )
}

// Where P3b.2 starts before the LE saves anything: the evoked functions
// P3b.1 names, or, with none, the table's one empty row.
export async function evokedFunctionsStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await evokedFunctionRows(database, projectId)

  return rows.length > 0 ? { evokedFunctions: rows } : {}
}
