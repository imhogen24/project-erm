import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { basisRows } from "@/lib/basis-parameters"
import { routes } from "@/lib/project-routes"
import {
  DOE_PLAN,
  POC_EVAL,
  PROOF_AND_BOUNDARY,
  SUBSYSTEMS_AND_TRL,
} from "@/lib/tool-id"

import {
  AT_APPROVAL,
  closingChecklist,
  DONE,
  OPEN,
  OPTIONAL,
} from "../closing-tables"
import {
  keptId,
  list,
  longText,
  rolePick,
  text,
  workedOut,
} from "../settled-tables"
import { targetColumns } from "../target-columns"
import { EARLIER_PHASES, NEEDED, NOT_NEEDED } from "./parity-tables"

// Pure data for 04H-P8.3 Vault, Hours & Handoff (no defineTool call), so
// lib/research-vault.ts can import its tables without loading the app definition.

// ---- 1. The closing checklist ----

// People tick it on the sheet, though most of its rows can only happen with the final
// approval, so the app works out all six.
export const CHECKLIST_ROWS = [
  {
    id: "ARC-01",
    control: "Supervisor's clearance",
    means: "The supervisor gives the final approval",
    owner: "Supervisor",
  },
  {
    id: "ARC-02",
    control: "Project read only",
    means: "Every screen of P1 to P8 and the thesis are locked",
    owner: "PL",
  },
  {
    id: "ARC-03",
    control: "Raw data kept",
    means:
      "Test data, calibration certificates and trial logs stay with the project",
    owner: "TE",
  },
  {
    id: "ARC-04",
    control: "Reuse as a template",
    means:
      "Each student decides on the page Portfolio, after the final approval. Names and the data of a host company are removed first",
    owner: "Every student",
  },
  {
    id: "ARC-05",
    control: "Hours logged",
    means: "Every phase below has its hours",
    owner: "PL",
  },
  {
    id: "ARC-06",
    control: "Portfolio page",
    means:
      "A page the team can share. It is private until the leader shares it",
    owner: "PL",
  },
] as const

export const checklistTable = closingChecklist(CHECKLIST_ROWS, [
  DONE,
  OPEN,
  AT_APPROVAL,
  OPTIONAL,
])

// ---- 2. The limits of the research ----

export const PENDING = "Pending"

export const YES = "Yes"

// Also on the title sheet of every research thesis (lib/research-vault.ts).
export const LIMITS = [
  {
    id: "ACK-01",
    limit:
      "This research shows whether the idea can work. It is not a detailed design with drawings and a parts list.",
    owner: "PL",
  },
  {
    id: "ACK-02",
    limit:
      "The search for earlier inventions compares technical points only. It is not legal advice on patents.",
    owner: "PL",
  },
  {
    id: "ACK-03",
    limit: "Costs are early estimates. Firm prices need a process design.",
    owner: "AN",
  },
] as const

export const limitsTable: TableField = {
  key: "limits",
  label: "Limits of this research",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: LIMITS.map((row) => ({ ...row })),
  rowName: { column: "id", fallback: "Limit" },
  columns: [
    // Narrow, so that Confirmed? is in view on a laptop.
    { key: "id", label: "ID", type: "text", isShort: true },
    { key: "limit", label: "Limit", type: "longText" },
    { key: "owner", label: "Owner", type: "text", isShort: true },
    {
      key: "about",
      label: "About",
      type: "text",
      systemFilled: true,
      wraps: true,
      isShort: true,
    },
    list("confirmed", "Confirmed?", [PENDING, YES], PENDING, {
      [YES]: "good",
    }),
  ],
}

// ---- 3. Hours and lessons learned ----

// One for each earlier phase, "P2 Field investigation". `short` is how a message names
// it, and `needs` the phase that must not be skipped.
export const HOURS_ROWS = EARLIER_PHASES.map(({ short, workbook, row }) => ({
  phase: row.phase,
  short,
  needs: [workbook],
}))

export const hoursTable: TableField = {
  key: "hours",
  label: "Hours and lessons learned",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: HOURS_ROWS.map(({ phase }) => ({ phase })),
  rowName: { column: "phase", fallback: "Phase" },
  columns: [
    { key: "phase", label: "Phase", type: "text" },
    {
      key: "needed",
      label: "Needed?",
      type: "select",
      options: [NEEDED, NOT_NEEDED],
      systemFilled: true,
      wraps: true,
    },
    longText("lesson", "Key lesson learned"),
    longText("improvement", "Recommended improvement"),
    // Those of the whole team together.
    { key: "estimated", label: "Est. Hrs", type: "number", required: true },
    { key: "actual", label: "Actual Hrs", type: "number", required: true },
    {
      key: "variance",
      label: "Variance (Hrs)",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "variancePercent",
      label: "Variance (%)",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
  ],
}

// ---- 4. What should follow ----

export const PRODUCT = routes["AC-PD"].name

export const NEW_LINE = routes["AC-PR-B"].name

// Work that becomes no project, such as a maintenance manual.
export const LATER_WORK = "Later work"

// What became of a handoff, worked out by the app (lib/handoff-status.ts). The ID of its
// project follows Started and Finished.
export const NO_PROJECT = "No project"

export const BLOCKED = "Blocked"

export const AFTER_APPROVAL = "After final approval"

export const READY = "Ready to start"

export const STARTED = "Started"

export const FINISHED = "Finished"

// The rows of approved work a handoff can build on, by the screen they are on.
export const BUILDS_ON = [
  { tool: POC_EVAL, field: "evaluations", describedBy: "capability" },
  { tool: PROOF_AND_BOUNDARY, field: "criteria", describedBy: "criterion" },
  { tool: DOE_PLAN, field: "hypotheses", describedBy: "statement" },
  { tool: SUBSYSTEMS_AND_TRL, field: "gaps", describedBy: "uncertainty" },
] as const

export const handoffsTable: TableField = {
  key: "handoffs",
  label: "What should follow",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Handoff" },
  columns: [
    keptId("Handoff ID", "HND-", "lastHandoff"),
    text("name", "Name"),
    list("becomes", "Becomes", [PRODUCT, NEW_LINE, LATER_WORK]),
    longText("scope", "What must be designed"),
    longText("shown", "What the research showed"),
    longText("open", "What is still to solve"),
    {
      key: "buildsOn",
      label: "Builds on",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: BUILDS_ON.map((source) => ({ ...source, column: "id" })),
    },
    list("priority", "Priority", ["High", "Medium", "Low"]),
    rolePick("owner", "Owner"),
    {
      ...workedOut("status", "Status"),
      tones: { [BLOCKED]: "bad", [STARTED]: "done", [FINISHED]: "done" },
    },
  ],
}

// One handoff of the table above that becomes a project of this kind. A pick of one that
// was removed, or that becomes something else now, is no pick any more.
const forHandoff = (becomes: string): Column => ({
  key: "for",
  label: "For",
  type: "select",
  options: [],
  optionsFrom: [
    {
      field: handoffsTable.key,
      column: "id",
      describedBy: "name",
      onlyWhere: { column: "becomes", is: becomes },
    },
  ],
  storesId: true,
  required: true,
})

// ---- 5. Targets for a product design ----

export const designTargetsTable: TableField = {
  key: "designTargets",
  label: "Targets for a product design",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Target" },
  columns: [
    keptId("Target ID", "HTG-", "lastTarget"),
    forHandoff(PRODUCT),
    ...targetColumns,
  ],
}

// ---- 6. Design basis for a new line ----

export const RAW_FEED_RATE = basisRows[0].parameter

export const OTHER = "Other"

const parameters = basisRows.map(({ parameter }) => parameter)

export const lineBasisTable: TableField = {
  key: "lineBasis",
  label: "Design basis for a new line",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Value" },
  columns: [
    keptId("Value ID", "HBS-", "lastValue"),
    forHandoff(NEW_LINE),
    list("parameter", "Design parameter", [...parameters, OTHER]),
    {
      key: "name",
      label: "Name",
      type: "text",
      usedWhen: { column: "parameter", is: [OTHER] },
    },
    { key: "value", label: "Value", type: "number", required: true },
    {
      ...text("unit", "Unit"),
      systemWhen: { column: "parameter", is: parameters },
    },
    text("shownBy", "Shown by"),
  ],
}
