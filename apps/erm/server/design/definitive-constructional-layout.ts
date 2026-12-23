import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P5b.1, Definitive Constructional Layout, the first tool of Workbook 5's
// P5b folder.
export const DEFINITIVE_CONSTRUCTIONAL_LAYOUT = "P5b.1"

const groups = z
  .object({
    groups: z
      .array(
        z
          .object({
            constructionalGroup: z.string().trim().catch(""),
          })
          .catch({ constructionalGroup: "" })
      )
      .catch([]),
  })
  .catch({ groups: [] })

// Where P5b.1 starts before the AE saves anything: one block per group on the
// project's locked P5a.5, in its order, with the group names as P5a.5 left
// them. The AE can rename, add or remove blocks; P5a.5 stays as it was.
export async function definitiveConstructionalLayoutStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const { groups: rows } = groups.parse(
    await lockedPayload(database, projectId, "P5a.5")
  )

  return {
    groups: rows
      .map((row) => row.constructionalGroup)
      .filter((name) => name !== "")
      .map((constructionalGroup) => ({ constructionalGroup })),
  }
}
