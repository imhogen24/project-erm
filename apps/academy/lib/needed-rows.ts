import type { JsonObject } from "@imhogen/engine/db/schema"
import { startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import {
  withoutUnneededCells,
  withUnneededRows,
  type UnneededRows,
} from "@imhogen/engine/fields/unneeded-rows"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"
import {
  RESEARCH_PARITY,
  RESEARCH_VAULT,
  TAG_PARITY,
  VAULT_LOCK,
} from "@/lib/tool-id"
import { AUDITS, tagAuditsTable } from "@/workbooks/03H/tag-tables"
import { EFFORT_ROWS, effortTable } from "@/workbooks/03H/vault-tables"
import {
  AUDITS as RESEARCH_AUDITS,
  researchAuditsTable,
} from "@/workbooks/04H/parity-tables"
import {
  HOURS_ROWS,
  hoursTable as researchHoursTable,
} from "@/workbooks/04H/vault-tables"

export { withoutUnneededCells, withUnneededRows }

// Fixed rows that not every project needs. A row names the earlier phases it is about, and
// a project whose route leaves one of them out, or that skips one, does not need the row.

type RouteRows = {
  // The key of the table.
  table: string
  // The earlier phases each of its fixed rows is about, in the order of the rows.
  needs: readonly (readonly Workbook[])[]
}

// By the screen's ID.
const routeRows = new Map<string, readonly RouteRows[]>([
  [
    TAG_PARITY,
    [{ table: tagAuditsTable.key, needs: AUDITS.map(({ needs }) => needs) }],
  ],
  [
    VAULT_LOCK,
    [{ table: effortTable.key, needs: EFFORT_ROWS.map(({ needs }) => needs) }],
  ],
  [
    RESEARCH_PARITY,
    [
      {
        table: researchAuditsTable.key,
        needs: RESEARCH_AUDITS.map(({ needs }) => needs),
      },
    ],
  ],
  [
    RESEARCH_VAULT,
    [
      {
        table: researchHoursTable.key,
        needs: HOURS_ROWS.map(({ needs }) => needs),
      },
    ],
  ],
])

export const isNeededOn = (
  needs: readonly Workbook[],
  route: readonly Workbook[]
): boolean => needs.every((workbook) => route.includes(workbook))

// Whether a screen has such rows, so nobody looks the route up for one that has none.
export const hasRouteRows = (toolId: string) => routeRows.has(toolId)

// The places of the rows of a screen that a project does not need, by the key of their
// table. It asks the route and the phases that are skipped now, never what a form sent.
export function unneededRowsOf(
  toolId: string,
  track: ServiceTrack,
  skipped: readonly Workbook[] = []
): UnneededRows {
  const route = routes[track].phases.flatMap(({ workbook }) =>
    skipped.includes(workbook) ? [] : [workbook]
  )

  return new Map(
    (routeRows.get(toolId) ?? []).map(({ table, needs }) => [
      table,
      needs.flatMap((each, index) => (isNeededOn(each, route) ? [] : [index])),
    ])
  )
}

// The answers with each cell of such a table that nobody has written in yet on what it
// starts with. A row that was not needed when the answers were saved, and is again now,
// has no such cell.
export function withStartsOfRows(
  tool: ToolDefinition,
  values: JsonObject
): JsonObject {
  const next = { ...values }

  for (const { table } of routeRows.get(tool.id) ?? []) {
    const field = tool.fields.find((each) => each.key === table)

    if (field?.type !== "table" || values[table] === undefined) {
      continue
    }

    const starts = startingFixedRows(field)

    next[table] = tableOf(values, table).map((row, index) => ({
      ...starts[index],
      ...row,
    }))
  }

  return next
}
