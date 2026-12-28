import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { CAPACITY_BASIS, TAKT_AND_TOC } from "@/lib/tool-id"
import {
  FAILED,
  keptId,
  longText,
  PASSED,
  pick,
  pickStudents,
  text,
  YES,
  type ColumnInput,
} from "@/workbooks/process-parts"

// The columns and lists of P2.3 and P2.4 in 03B. The screens, live values, checks and
// linked-project results all read the same constants (lib/toc-analysis.ts,
// workbooks/03B/gate.ts, workbooks/03B/results.ts).

export const LEAST_FINDINGS = 4

export const LEAST_ACTIONS = 4

export const BOTTLENECK = "Bottleneck (over takt)"

export const WITHIN_TAKT = "Within takt"

export const PRIMARY_BOTTLENECK = "Primary Bottleneck"

export const SECONDARY_CONSTRAINT = "Secondary Constraint"

export const DOWNSTREAM_SYMPTOM = "Downstream Symptom"

export const QUICK_WIN_LOSS = "Quick-Win Loss"

export const classifications = [
  PRIMARY_BOTTLENECK,
  SECONDARY_CONSTRAINT,
  DOWNSTREAM_SYMPTOM,
  QUICK_WIN_LOSS,
] as const

export const TARGET_P6 = "P6 Layout / Equip"

export const TARGET_AC_PD = "AC-PD Custom / P6"

export const TARGET_NO_EQUIP = "No Equip Change"

export const TARGET_QUICK_WIN = "Immediate Quick-Win"

export const targetPhases = [
  TARGET_P6,
  TARGET_AC_PD,
  TARGET_NO_EQUIP,
  TARGET_QUICK_WIN,
] as const

export const ROUTE_P6 = "AC-PR.P6 (Layout/Sim)"

export const ROUTE_AC_PD = "AC-PD (Custom Equip)"

export const ROUTE_QUICK_WIN = "Immediate Quick-Win"

export const routingTargets = [ROUTE_P6, ROUTE_AC_PD, ROUTE_QUICK_WIN] as const

export const STATUS_PLANNED = "Planned"

export const STATUS_ROUTE_AC_PD = "Route AC-PD"

export const STATUS_APPROVED = "Approved"

export const STATUS_COMPLETE = "Complete"

export const actionStatuses = [
  STATUS_PLANNED,
  STATUS_ROUTE_AC_PD,
  STATUS_APPROVED,
  STATUS_COMPLETE,
] as const

export const BELOW_NEEDED_GAIN = "Below what the line needs"

export const taktColumns: ColumnInput[] = [
  {
    key: "id",
    label: "WS ID",
    type: "text",
    systemFilled: true,
    isShort: true,
  },
  { key: "station", label: "Workstation", type: "text", systemFilled: true },
  {
    key: "cycle",
    label: "Eff. Cycle (min)",
    type: "number",
    systemFilled: true,
  },
  {
    key: "takt",
    label: "Takt Time (min)",
    type: "number",
    systemFilled: true,
  },
  {
    key: "utilization",
    label: "Utilization (%)",
    type: "text",
    systemFilled: true,
    wraps: true,
    isShort: true,
  },
  {
    key: "status",
    label: "Constraint Status",
    type: "select",
    options: [BOTTLENECK, WITHIN_TAKT],
    systemFilled: true,
    tones: { [WITHIN_TAKT]: "good", [BOTTLENECK]: "bad" },
    warnsOn: [BOTTLENECK],
  },
  text("queue", "Queue / WIP Observed"),
  {
    key: "priority",
    label: "TOC Priority",
    type: "text",
    systemFilled: true,
    wraps: true,
    isShort: true,
  },
]

export const findingColumns: ColumnInput[] = [
  keptId("TOC ID", "TOC-", "lastFinding"),
  longText("phenomenon", "Observed Floor Phenomenon"),
  {
    key: "station",
    label: "Linked WS",
    type: "select",
    options: [],
    optionsFrom: [
      {
        tool: CAPACITY_BASIS,
        field: "stations",
        column: "id",
        describedBy: "name",
      },
    ],
    storesId: true,
    required: true,
  },
  pick("classification", "Classification", [...classifications]),
  longText("rootCause", "Root Cause Explanation"),
  {
    key: "gain",
    label: "Throughput Gain (kg/hr)",
    type: "number",
    required: true,
  },
  {
    key: "targetPhase",
    label: "Target Phase",
    type: "select",
    options: [...targetPhases],
    optionNames: {
      [TARGET_AC_PD]: "Custom machine (AC-PD) / P6",
    },
    required: true,
  },
  pick("verified", "Verified?", [YES, "No"], "No"),
]

export const summaryRows = [
  { id: "SUM-01", dimension: "System Takt Time", source: "P2.1" },
  { id: "SUM-02", dimension: "Primary Bottleneck Cycle", source: "P2.1" },
  { id: "SUM-03", dimension: "Effective Line Throughput", source: "P2.2" },
  { id: "SUM-04", dimension: "Minimum Workstation OEE", source: "P2.2" },
  { id: "SUM-05", dimension: "Debottleneck Gain Potential", source: "P2.3" },
]

export const summaryColumns: ColumnInput[] = [
  { key: "id", label: "Metric ID", type: "text" },
  { key: "dimension", label: "Diagnostic Dimension", type: "text" },
  {
    key: "finding",
    label: "Finding",
    type: "longText",
    systemFilled: true,
  },
  {
    key: "value",
    label: "Key Value",
    type: "text",
    systemFilled: true,
    isShort: true,
  },
  {
    key: "target",
    label: "Target / Limit",
    type: "text",
    systemFilled: true,
    isShort: true,
  },
  { key: "source", label: "Source", type: "text" },
  {
    key: "status",
    label: "Gate Status",
    type: "select",
    options: [PASSED, FAILED],
    systemFilled: true,
    tones: { [PASSED]: "good", [FAILED]: "bad" },
    warnsOn: [FAILED],
  },
]

export const actionColumns: ColumnInput[] = [
  keptId("Action ID", "ACT-", "lastAction"),
  {
    key: "finding",
    label: "Constraint / Opportunity",
    type: "select",
    options: [],
    optionsFrom: [
      {
        tool: TAKT_AND_TOC,
        field: "findings",
        column: "id",
        describedBy: "phenomenon",
      },
    ],
    storesId: true,
    required: true,
  },
  {
    key: "station",
    label: "Station",
    type: "text",
    systemFilled: true,
    wraps: true,
  },
  longText("intervention", "Proposed Engineering Intervention"),
  {
    key: "gain",
    label: "Est. Gain (kg/hr)",
    type: "text",
    systemFilled: true,
    wraps: true,
    isShort: true,
  },
  {
    key: "routing",
    label: "Routing Target",
    type: "select",
    options: [...routingTargets],
    optionNames: {
      [ROUTE_P6]: "Layout and simulation (P6)",
      [ROUTE_AC_PD]: "Custom machine (AC-PD)",
    },
    required: true,
  },
  {
    key: "machine",
    label: "Custom Machine",
    type: "text",
    usedWhen: { column: "routing", is: [ROUTE_AC_PD] },
  },
  pickStudents("owner", "Owner"),
  {
    key: "status",
    label: "Status",
    type: "select",
    options: [...actionStatuses],
    startsAs: STATUS_PLANNED,
    optionNames: {
      [STATUS_ROUTE_AC_PD]: "Route to a custom machine project",
    },
    required: true,
  },
]

// Plain table fields shared by the screens and lib/toc-analysis.ts without pulling
// defineTool into pure functions or results.ts.
// SAFETY: every column in findingColumns and actionColumns is a valid Column.
export const findingsTable: TableField = {
  key: "findings",
  label: "Symptom vs. root cause",
  type: "table",
  required: true,
  startsWithRow: LEAST_FINDINGS,
  leastRows: LEAST_FINDINGS,
  confirmRemove: true,
  columns: findingColumns as Column[],
}

// SAFETY: every column in actionColumns is a valid Column.
export const actionsTable: TableField = {
  key: "actions",
  label: "Debottlenecking & downstream routing",
  type: "table",
  required: true,
  startsWithRow: LEAST_ACTIONS,
  leastRows: LEAST_ACTIONS,
  confirmRemove: true,
  columns: actionColumns as Column[],
}
