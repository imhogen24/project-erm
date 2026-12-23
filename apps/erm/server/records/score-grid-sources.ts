import type { JsonObject } from "@/db/schema"
import {
  emptyGroup,
  scoreGridOf,
  sourceCount,
} from "@imhogen/engine/fields/score-grid"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedConceptCount } from "@/server/design/concept-synthesis"
import type {
  ScoreGridField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"

import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

function scoreGrids(fields: readonly ToolDefinition["fields"][number][]) {
  return fields.flatMap((field) => (field.type === "scoreGrid" ? [field] : []))
}

// How many groups each score grid starts on: one per concept of its
// `groupsFrom` tool's locked concept grid, such as P4.3's syntheses from
// P4.2a's concepts, by field.
async function startingCounts(
  database: Reader,
  projectId: string,
  grids: ScoreGridField[]
): Promise<Map<string, number>> {
  return new Map(
    await Promise.all(
      grids.map(
        async (field) =>
          [
            field.key,
            await lockedConceptCount(database, projectId, field.groupsFrom),
          ] as const
      )
    )
  )
}

// The tool as shown on the project: each score grid knows how many groups
// it starts on.
export async function withScoreGridCounts(
  database: Reader,
  projectId: string,
  tool: ToolDefinition
): Promise<ToolDefinition> {
  const grids = scoreGrids(tool.fields)

  if (grids.length === 0) {
    return tool
  }

  const counts = await startingCounts(database, projectId, grids)

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type === "scoreGrid"
        ? {
            ...field,
            groupsFrom: {
              ...field.groupsFrom,
              count: counts.get(field.key) ?? 0,
            },
          }
        : field
    ),
  }
}

// Where each score grid of a tool starts before anything is saved: one
// empty group per concept of its source, which stay.
export async function scoreGridStart(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<JsonObject> {
  const grids = scoreGrids(tools.getTool(toolId)?.fields ?? [])
  const counts = await startingCounts(database, projectId, grids)

  return Object.fromEntries(
    grids.map((field) => [
      field.key,
      {
        groups: Array.from({ length: counts.get(field.key) ?? 0 }, () =>
          emptyGroup(field.rows.length, true)
        ),
      },
    ])
  )
}

// What stops a submit: a score grid that no longer starts on exactly its
// source's concepts, one each, such as a synthesis started from P4.2a that
// was removed.
export async function unmetScoreGridSources(
  database: Reader,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const grids = scoreGrids(tools.getTool(record.toolId)?.fields ?? [])

  if (grids.length === 0) {
    return []
  }

  const counts = await startingCounts(database, record.projectId, grids)

  return grids.flatMap((field) => {
    const value = scoreGridOf(record.payload[field.key])
    const count = counts.get(field.key) ?? 0
    const sources = value.groups.filter((each) => each.source).length

    return sourceCount(value) === count && sources === count
      ? []
      : [
          {
            field: field.key,
            message: `Must keep the ${count} ${field.groupsName} from ${field.groupsFrom.tool}`,
          },
        ]
  })
}
