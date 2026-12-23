import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"
import { tools } from "@imhogen/engine/tools/registry"
import { groupTitle, scoreGridOf } from "@imhogen/engine/fields/score-grid"

type Reader = Pick<Transaction, "select">

// P4.5b, the final organ structure and its variants, the last P4 tool of
// Workbook 5.
export const FINAL_ORGAN_STRUCTURE = "P4.5b"

// P4.3, whose syntheses P4.5b draws, one block each.
const SYNTHESES = { tool: "P4.3", field: "evaluation" }

// One row per synthesis of the project's locked P4.3, in its order: its
// title, such as "Synthesis 1 · Concept A", "Selected" on the one picked
// there, and an ORGID of its place, 1, 2, 3, which the LE may change.
export async function finalOrganStructureRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const grid = tools
    .getTool(SYNTHESES.tool)
    ?.fields.find((field) => field.key === SYNTHESES.field)

  if (grid?.type !== "scoreGrid") {
    return []
  }

  const payload = await lockedPayload(database, projectId, SYNTHESES.tool)
  const value = scoreGridOf(payload[SYNTHESES.field])
  const selected = grid.summary.decision.exactlyOne

  return value.groups.map((group, index) => ({
    synthesis: groupTitle(grid, value, index),
    decision: group.decision === selected ? selected : "",
    orgId: String(index + 1),
  }))
}

// Where P4.5b starts before the LE saves anything: one block per P4.3
// synthesis.
export async function finalOrganStructureStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await finalOrganStructureRows(database, projectId)

  return rows.length > 0 ? { variants: rows } : {}
}
