import { newRow } from "@imhogen/engine/fields/fixed-rows"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { JsonObject } from "@/db/schema"
import type { CarriedResult } from "@/lib/carried-result"
import { DESIGN_BRIEF, MASTER_SPEC, SYSTEM_REQS } from "@/lib/tool-id"
import { briefTexts, DRAFT, statusKeyOf } from "@/workbooks/02A/fixed-rows"
import { masterDesignSpec } from "@/workbooks/02A/master-design-spec"
import { systemReqs } from "@/workbooks/02A/requirements"

const isTable = (field: { type: string }): field is TableField =>
  field.type === "table"

// The rows a table starts with, followed by empty ones until it has as many as an
// empty one opens on. None has an ID: the server gives them with the first save.
function filledUp(
  fields: readonly { key: string; type: string }[],
  key: string,
  rows: JsonObject[]
): JsonObject[] {
  const table = fields.filter(isTable).find((field) => field.key === key)!

  const missing = Math.max(0, Number(table.startsWithRow ?? 0) - rows.length)

  return [
    ...rows.map((row) => ({ ...newRow(table), ...row })),
    ...Array.from({ length: missing }, () => newRow(table)),
  ]
}

// What a screen of the first phase of a product design starts with, when the project was
// started from a result of `source`, a project's ID. Empty for a screen the result
// brings nothing to. Nothing carried counts as checked, and which requirement a
// specification answers is left to the team.
export function startFromResult(
  toolId: string,
  { id, background, requirements, targets }: CarriedResult,
  source: string
): JsonObject {
  switch (toolId) {
    case DESIGN_BRIEF:
      return {
        backgroundContext: background,
        ...Object.fromEntries(
          briefTexts.map(({ key }) => [statusKeyOf(key), DRAFT])
        ),
      }
    case SYSTEM_REQS:
      return {
        requirements: filledUp(
          systemReqs.fields,
          "requirements",
          requirements.map(({ statement, priority }) => ({
            statement,
            priority,
            rationale: `From ${source}, ${id}`,
          }))
        ),
      }
    case MASTER_SPEC:
      return {
        specifications: filledUp(
          masterDesignSpec.fields,
          "specifications",
          // A target has the cells of a specification.
          targets.map((target) => ({ ...target }))
        ),
      }
    default:
      return {}
  }
}
