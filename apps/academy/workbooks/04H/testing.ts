// The list of samples first: one that is asked for alone reads the list, which reads it.
import "@/scripts/db/all-samples"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"

import type { Workbook } from "@/db/workbook-list"
import { tableOf, type LastPhaseApproved } from "@/lib/gate"
import { startingLimits } from "@/lib/project-limits"
import { routes } from "@/lib/project-routes"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import {
  benchmarkSample,
  benchmarkScreens,
  literatureScreens,
} from "@/scripts/db/samples/rdp-433"
import { experimentAnswers } from "@/scripts/db/seed-experiments"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "@/scripts/db/seed-feasibility"
import { proofAnswers } from "@/scripts/db/seed-proof"

// The approved work of the research sample for the tests of the pure functions of
// 04H-P8.1, with the IDs a save gives and what a submitted screen holds of others. The
// caller loads "@/lib/tools" first.

export type Approved = LastPhaseApproved

export function closedWork(
  outcome: "Supported" | "Refuted" = "Supported"
): Approved {
  const { screens = [], nextScreens = [] } = benchmarkSample

  const all = [
    ...[...screens, ...nextScreens].flatMap(({ records }) => records),
    ...literatureScreens,
    ...benchmarkScreens,
    { toolId: REQS_AND_CONSTRAINTS, values: sampleRequirements },
    { toolId: SUBSYSTEMS_AND_TRL, values: sampleSubsystems },
    { toolId: TRADE_STUDY_AND_SUPPLY, values: sampleTradeStudy },
    { toolId: RISK_AND_GO_NO_GO, values: sampleRiskAndDecision },
    ...experimentAnswers(outcome),
    ...proofAnswers,
  ]

  const saved: Record<string, JsonObject> = {}

  for (const { toolId, values } of all) {
    saved[toolId] = withGivenIds(toolId, undefined, values)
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
    phases: routes["AC-RD"].phases
      .slice(0, -1)
      .map(({ workbook, name, gate }) => ({
        workbook,
        name,
        gate,
        version: 1,
        state: "approved",
        isThesisOnly: false,
        hasOpenMark: false,
        limits: startingLimits,
      })),
    records: saved,
  }
}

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

// The same after a thesis-only pass that left these phases out, which have no approved
// answers then.
export const skipping = (
  work: Approved,
  skipped: readonly Workbook[]
): Approved => ({
  phases: work.phases.map((phase) =>
    skipped.includes(phase.workbook)
      ? {
          ...phase,
          version: undefined,
          state: undefined,
          skipped: { by: "P6", result: "Tests disprove the idea" },
        }
      : phase
  ),
  records: Object.fromEntries(
    Object.entries(work.records).filter(
      ([toolId]) => !skipped.some((workbook) => toolId.startsWith(workbook))
    )
  ),
})

const PERCENT = "Enter 0 or more, and less than 100."

// A number for each parameter of a design basis, with what 03C-P3.1 says of it, or
// nothing where it takes it.
export const BASIS_VALUES: [
  parameter: string,
  value: number,
  message: string | undefined,
][] = [
  ["Raw Feed Rate", 0, "Enter a number above 0."],
  ["Raw Feed Moisture Content", 100, PERCENT],
  ["Target Product Moisture", -1, PERCENT],
  ["Ambient Air & Feed Temperature", -5, undefined],
  ["Daily Operating Schedule", 25, "Enter a number above 0, up to 24."],
  ["Ambient Thermal Heat Loss Factor", 100, PERCENT],
  ["Other", -5, undefined],
]
