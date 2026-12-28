import type { TableField } from "@imhogen/engine/tools/define-tool"

import { phaseOfRoute, routes } from "@/lib/project-routes"
import { TRIAL_LOG } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { trialsTable } from "./trial-tables"

// The readiness matrix and executive summary rows of P7.5 as data.

export const LEAST_CAPABILITIES = 5

export const MOST_BENCH_TRL = 4

export const ROUTE_NEXT_OPTIONS = [
  routes["AC-PD"].name,
  routes["AC-PR-A"].name,
  routes["AC-PR-B"].name,
  phaseOfRoute("AC-RD", "04H")!.name,
]

export const evaluationsTable: TableField = {
  key: "evaluations",
  label: "Readiness & limitations matrix",
  type: "table",
  required: true,
  startsWithRow: LEAST_CAPABILITIES,
  leastRows: LEAST_CAPABILITIES,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Capability" },
  columns: [
    keptId("Eval ID", "EVL-", "lastEvaluation"),
    text("capability", "Capability / Question"),
    {
      key: "shownBy",
      label: "Shown By",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: TRIAL_LOG,
          field: trialsTable.key,
          column: "id",
          describedBy: "scenario",
        },
      ],
      required: true,
    },
    longText("evidence", "Demonstrated Evidence"),
    longText("gap", "Remaining Scale-Up Gap"),
    { ...workedOut("targetTrl", "Target TRL"), isShort: true },
    {
      key: "achievedTrl",
      label: "Achieved TRL",
      type: "number",
      required: true,
    },
    {
      key: "routeNext",
      label: "Route Next",
      type: "select",
      multiple: true,
      options: ROUTE_NEXT_OPTIONS,
      required: true,
    },
    list("verified", "Verified?", [YES, NO], NO, { [YES]: "good" }),
  ],
}

export const summaryRows = [
  { section: "Boundary & Demo Criteria", source: "P7.1", owner: "DE" },
  { section: "PoC Arch & Budget Cap", source: "P7.2", owner: "DE" },
  {
    section: "Pre-Trial Inspection & Trials",
    source: "P7.3, P7.4",
    owner: "TE",
  },
  { section: "TRL Evaluation", source: "P7.5", owner: "DE" },
]
