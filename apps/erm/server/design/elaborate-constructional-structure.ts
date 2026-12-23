import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P5a.4, Elaborate Constructional Structure, the fourth tool of Workbook 5's
// P5a folder.
export const ELABORATE_CONSTRUCTIONAL_STRUCTURE = "P5a.4"

const requirements = z
  .object({
    requirements: z
      .array(
        z
          .object({
            constructionalGroup: z.string().trim().catch(""),
          })
          .catch({ constructionalGroup: "" })
      )
      .catch([]),
  })
  .catch({ requirements: [] })

// Where P5a.4 starts before the AE saves anything: one block per different
// Constructional Group/Part on the project's locked P5a.1, in its order, with
// the group name copied in and one empty dimension row. The AE can rename the
// group, add or remove blocks and rows; P5a.1 stays as it was.
export async function elaborateConstructionalStructureStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const { requirements: rows } = requirements.parse(
    await lockedPayload(database, projectId, "P5a.1")
  )

  const seen = new Set<string>()
  const groups: string[] = []

  for (const row of rows) {
    const name = row.constructionalGroup
    const key = name.toLocaleLowerCase()

    if (name === "" || seen.has(key)) {
      continue
    }

    seen.add(key)
    groups.push(name)
  }

  return {
    groups: groups.map((constructionalGroup) => ({
      constructionalGroup,
      dimensions: [{}],
    })),
  }
}
