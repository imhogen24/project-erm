import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P5a.2, the detailed constructional requirements, the second tool of
// Workbook 5's P5a folder.
export const DETAILED_CONSTRUCTIONAL_REQUIREMENTS = "P5a.2"

const requirements = z
  .object({
    requirements: z
      .array(
        z
          .object({
            constructionalGroup: z.string().trim().catch(""),
            requirement: z.string().trim().catch(""),
          })
          .catch({ constructionalGroup: "", requirement: "" })
      )
      .catch([]),
  })
  .catch({ requirements: [] })

// Where P5a.2 starts before the LE saves anything: one row per
// requirement on the project's locked P5a.1, in its order, with its
// Constructional Group/Part and Requirement copied in. The LE can change
// both and add or remove rows; P5a.1 stays as it was.
export async function detailedConstructionalRequirementsStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const { requirements: rows } = requirements.parse(
    await lockedPayload(database, projectId, "P5a.1")
  )

  return {
    requirements: rows.map((row) => ({
      constructionalGroup: row.constructionalGroup,
      requirement: row.requirement,
    })),
  }
}
