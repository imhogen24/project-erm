import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { Workbook } from "@/db/workbook-list"
import { FINISHED, LINKED, WAITING_LIST } from "@/lib/custom-machines"

import {
  AT_APPROVAL,
  closingChecklist,
  DONE,
  NOT_NEEDED,
  OPTIONAL,
} from "../closing-tables"
import { EARLIER_PHASES, NEEDED } from "./tag-tables"

// Pure data for 03H-P8.3 Portfolio & Vault Lock (no defineTool call), so lib/vault-lock.ts
// can import its tables without loading the app definition.

// The closing checklist of the sheet. People tick it there, though most of its rows can
// only happen with the final approval, so the app works out all six.
export const CHECKLIST_ROWS = [
  {
    id: "ARC-01",
    control: "Project read only",
    means: "Every screen, drawing and model file is locked",
    owner: "PL",
  },
  {
    id: "ARC-02",
    control: "Personal data kept private",
    means:
      "The portfolio shows no phone number, email or student ID, and a name only when that student agrees",
    owner: "PL, CA",
  },
  {
    id: "ARC-03",
    control: "Custom machines handed over",
    means: "Each has its own product design project, or is on the waiting list",
    owner: "DE",
  },
  {
    id: "ARC-04",
    control: "Reuse as a template",
    means:
      "Each student decides on the page Portfolio, after the final approval",
    owner: "Every student",
  },
  {
    id: "ARC-05",
    control: "Building works left out",
    means:
      "Civil foundations, building works and construction of the plant are not part of this project. The supervisor confirms it with the final approval",
    owner: "Supervisor",
  },
  {
    id: "ARC-06",
    control: "Portfolio page",
    means:
      "A page the team can share. It is private until the leader shares it",
    owner: "PL",
  },
] as const

export const vaultChecklistTable = closingChecklist(CHECKLIST_ROWS, [
  DONE,
  AT_APPROVAL,
  NOT_NEEDED,
  OPTIONAL,
])

export const customMachinesTable: TableField = {
  key: "customMachines",
  label: "Custom machines",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  emptySays: "No custom machines.",
  columns: [
    {
      key: "machine",
      label: "Machine",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "name",
      label: "Name",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "from",
      label: "From",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [LINKED, FINISHED, WAITING_LIST],
      systemFilled: true,
      wraps: true,
    },
    {
      key: "project",
      label: "Project",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
  ],
}

type EffortRow = {
  phase: string
  // As a message names it.
  short: string
  // The phases the route must have. None for a row that every route needs.
  needs: readonly Workbook[]
}

const LAST_TWO = "P7 and P8"

export const EFFORT_ROWS: readonly EffortRow[] = [
  { phase: "Project setup", short: "Project setup", needs: [] },
  ...EARLIER_PHASES.filter(({ workbook }) => workbook !== "03G").map(
    ({ phase, short, workbook }) => ({ phase, short, needs: [workbook] })
  ),
  { phase: LAST_TWO, short: LAST_TWO, needs: [] },
]

export const RATINGS = [
  "Under Budget",
  "On Target",
  "Slight Over",
  "Needs Re-Scope",
]

export const effortTable: TableField = {
  key: "hours",
  label: "Hours and findings",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: EFFORT_ROWS.map(({ phase }) => ({ phase })),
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
    {
      key: "finding",
      label: "Primary calibration finding",
      type: "longText",
      required: true,
    },
    // Those of the whole team together.
    { key: "estimated", label: "Est. Hrs", type: "number", required: true },
    { key: "actual", label: "Actual Hrs", type: "number", required: true },
    {
      key: "variance",
      label: "Variance (hrs)",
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
    {
      key: "rating",
      label: "Cycle Rating",
      type: "select",
      options: RATINGS,
      required: true,
    },
  ],
}
