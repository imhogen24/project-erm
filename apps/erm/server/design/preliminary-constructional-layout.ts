import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P5a.5, Preliminary Constructional Layout, the fifth tool of Workbook 5's
// P5a folder.
export const PRELIMINARY_CONSTRUCTIONAL_LAYOUT = "P5a.5"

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

// Where P5a.5 starts before the AE saves anything: one block per group on the
// project's locked P5a.4, in its order, with the group names as P5a.4 left
// them. The AE can rename, add or remove blocks; P5a.4 stays as it was.
export async function preliminaryConstructionalLayoutStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const { groups: rows } = groups.parse(
    await lockedPayload(database, projectId, "P5a.4")
  )

  return {
    groups: rows
      .map((row) => row.constructionalGroup)
      .filter((name) => name !== "")
      .map((constructionalGroup) => ({ constructionalGroup })),
  }
}
