import {
  withoutUnneededCells,
  withUnneededRows,
  type UnneededRows,
} from "@imhogen/engine/fields/unneeded-rows"

import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { routes } from "@/lib/project-routes"
import { TAG_PARITY, VAULT_LOCK } from "@/lib/tool-id"
import { AUDITS, tagAuditsTable } from "@/workbooks/03H/tag-tables"
import { EFFORT_ROWS, effortTable } from "@/workbooks/03H/vault-tables"

export { withoutUnneededCells, withUnneededRows }

// Fixed rows that not every route needs. A row names the earlier phases it is about, and
// a project whose route leaves one of them out does not need the row.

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
])

export const isNeededOn = (
  needs: readonly Workbook[],
  route: readonly Workbook[]
): boolean => needs.every((workbook) => route.includes(workbook))

// Whether a screen has such rows, so nobody looks the route up for one that has none.
export const hasRouteRows = (toolId: string) => routeRows.has(toolId)

// The places of the rows of a screen that a route does not need, by the key of their
// table. It asks the route alone, never what a form sent.
export function unneededRowsOf(
  toolId: string,
  track: ServiceTrack
): UnneededRows {
  const route = routes[track].phases.map(({ workbook }) => workbook)

  return new Map(
    (routeRows.get(toolId) ?? []).map(({ table, needs }) => [
      table,
      needs.flatMap((each, index) => (isNeededOn(each, route) ? [] : [index])),
    ])
  )
}
