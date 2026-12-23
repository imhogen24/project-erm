import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// D6.5.3, the drafting execution engine, the fourth tool of Workbook 6's
// Drafting folder.
export const DRAFTING_EXECUTION = "D6.5.3"

// The seven drafting phases, each a select column of D6.5.3, in order.
export const draftingPhases = [
  ["representation", "1. Rep"],
  ["presentation", "2. Pres"],
  ["sheetMetal", "3. Sht Metal"],
  ["placement", "4. Place"],
  ["bom", "5. BOM"],
  ["dimensions", "6. Dims"],
  ["notes", "7. Notes"],
] as const

const levels = ["level6", "level5", "level4", "level3", "level2", "level1"]

const items = z
  .object({
    items: z.array(z.record(z.string(), z.unknown()).catch({})).catch([]),
  })
  .catch({ items: [] })

const name = z.string().trim().catch("")

// One row per item of the project's locked D6.5.2, in its order: its
// Component Name, the deepest Level filled in, such as "Disc 152F-406",
// and every phase Pending.
export async function draftingRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { items: rows } = items.parse(
    await lockedPayload(database, projectId, "D6.5.2")
  )

  return rows.map((row) => ({
    componentName:
      levels.map((level) => name.parse(row[level])).find(Boolean) ?? "",
    ...Object.fromEntries(draftingPhases.map(([key]) => [key, "Pending"])),
  }))
}

// Where D6.5.3 starts before the AE saves anything: D6.5.2's items, or,
// with none, the table's one empty row.
export async function draftingExecutionStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await draftingRows(database, projectId)

  return rows.length > 0 ? { components: rows } : {}
}
