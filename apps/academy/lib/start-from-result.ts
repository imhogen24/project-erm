import { newRow, startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { JsonObject } from "@/db/schema"
import { basisRows } from "@/lib/basis-parameters"
import type { CarriedFact, CarriedResult } from "@/lib/carried-result"
import { numberOf } from "@/lib/cell-values"
import {
  DESIGN_BASIS,
  DESIGN_BRIEF,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { briefTexts, DRAFT, statusKeyOf } from "@/workbooks/02A/fixed-rows"
import { masterDesignSpec } from "@/workbooks/02A/master-design-spec"
import { systemReqs } from "@/workbooks/02A/requirements"
import { designBasisTable, otherParametersTable } from "@/workbooks/03C/tables"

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

const isFixed = ({ key }: CarriedFact) => basisRows.some(({ id }) => id === key)

// The design basis of a new line: the six parameters at their fixed rows, and every other
// number as a parameter of the team's own. Each filled row says where it is from, and none
// is locked.
function designBasisFrom(facts: CarriedFact[], standard: string): JsonObject {
  return {
    [designBasisTable.key]: startingFixedRows(designBasisTable).map(
      (row): JsonObject => {
        const fact = facts.find(({ key }) => key === row.id)

        return fact ? { ...row, value: fact.value, standard } : row
      }
    ),
    [otherParametersTable.key]: facts.flatMap((fact): JsonObject[] => {
      // A text, such as what it builds on, is no nominal value.
      const value = numberOf(fact.value)

      return isFixed(fact) || value === undefined
        ? []
        : [
            {
              ...newRow(otherParametersTable),
              parameter: fact.label,
              value,
              ...(fact.unit && { unit: fact.unit }),
              standard,
            },
          ]
    }),
  }
}

// What a screen of the first phase of a design starts with, when the project was
// started from a result of `source`, a project's ID. Empty for a screen the result
// brings nothing to. Nothing carried counts as checked, and which requirement a
// specification answers is left to the team.
export function startFromResult(
  toolId: string,
  { id, background, facts, requirements, targets }: CarriedResult,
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
    case DESIGN_BASIS:
      return designBasisFrom(facts, `From ${source}, ${id}`)
    default:
      return {}
  }
}
