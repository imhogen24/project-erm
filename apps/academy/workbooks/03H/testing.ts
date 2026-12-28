import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"

import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  tableOf,
  type ApprovedPhaseWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { limitsFrom } from "@/lib/project-limits"
import { routes } from "@/lib/project-routes"
import {
  improvedLinePhases,
  newLineLead,
  newLinePhases,
} from "@/scripts/db/samples/rdp-452"

// The approved work of the two samples of RDP-452 for the tests of the pure functions of
// 03H-P8.1, with the IDs a save gives and what a submitted screen holds of others. The
// caller loads "@/lib/tools" first.

export type Approved = LastPhaseApproved

function approvedWork(
  track: ServiceTrack,
  handed: ReturnType<typeof newLinePhases>
): Approved {
  const saved: Record<string, JsonObject> = {}

  for (const { records } of handed) {
    for (const { toolId, values } of records) {
      saved[toolId] = withGivenIds(toolId, undefined, values)
    }
  }

  // What a screen copies of an earlier one, kept as it was submitted.
  for (const toolId of Object.keys(saved)) {
    for (const field of getTool(toolId)?.fields ?? []) {
      const source = "inherited" in field ? field.inherited : undefined

      if (source && "tool" in source && source.tool && source.field) {
        const value = saved[source.tool]?.[source.field]

        if (value !== undefined) {
          saved[toolId] = { ...saved[toolId], [field.key]: value }
        }
      }
    }
  }

  return {
    phases: routes[track].phases
      .slice(0, -1)
      .map(({ workbook, name, gate }) => ({
        workbook,
        name,
        gate,
        version: 1,
        state: "approved",
        isThesisOnly: false,
        hasOpenMark: false,
        limits: limitsFrom(
          Object.fromEntries(
            handed.flatMap(({ limits = [] }) =>
              limits.map(({ limit, value }) => [limit, Number(value)])
            )
          )
        ),
      })),
    records: saved,
  }
}

export const newLine = () => approvedWork("AC-PR-B", newLinePhases(newLineLead))

export const existingLine = () =>
  approvedWork("AC-PR-A", improvedLinePhases(newLineLead))

type Rows = JsonObject[]

// The same with other rows in one table of an earlier screen.
export const withRows = (
  work: Approved,
  toolId: string,
  table: string,
  change: (rows: Rows) => Rows
): Approved => ({
  ...work,
  records: {
    ...work.records,
    [toolId]: {
      ...work.records[toolId],
      [table]: change(tableOf(work.records[toolId], table)),
    },
  },
})

export const without =
  (id: string) =>
  (rows: Rows): Rows =>
    rows.filter((row) => row.id !== id)

export const changed =
  (id: string, cells: JsonObject) =>
  (rows: Rows): Rows =>
    rows.map((row) => (row.id === id ? { ...row, ...cells } : row))

export const withPhase = (
  work: Approved,
  workbook: Workbook,
  standing: Partial<ApprovedPhaseWork>
): Approved => ({
  ...work,
  phases: work.phases.map((phase) =>
    phase.workbook === workbook ? { ...phase, ...standing } : phase
  ),
})
