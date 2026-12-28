import type { TableField } from "@imhogen/engine/tools/define-tool"

import {
  AT_APPROVAL,
  closingChecklist,
  DONE,
  OPEN,
  OPTIONAL,
} from "../closing-tables"
import { DELIVERABLE_PHASES } from "./parity-tables"

// The closing checklist of the sheet. People tick it there, though three of its rows can
// only happen with the final approval, so the app works out all five.
export const CHECKLIST_ROWS = [
  {
    id: "ARC-01",
    control: "All phases P1 to P6 approved",
    means: "The supervisor approved each one, and no change is open",
    owner: "PL",
  },
  {
    id: "ARC-02",
    control: "Project read only",
    means: "Every screen, drawing and test log is locked",
    owner: "CA",
  },
  {
    id: "ARC-03",
    control: "Thesis and slides kept",
    means: "The thesis PDF and the defence slides stay with the project",
    owner: "PL",
  },
  {
    id: "ARC-04",
    control: "Portfolio page",
    means:
      "A page the team can share. It is private until the leader shares it",
    owner: "PL",
  },
  {
    id: "ARC-05",
    control: "Reuse as a template",
    means:
      "Each student decides on the page Portfolio, after the final approval",
    owner: "Every student",
  },
] as const

export const checklistTable = closingChecklist(CHECKLIST_ROWS, [
  DONE,
  OPEN,
  AT_APPROVAL,
  OPTIONAL,
])

export const DIFFICULTIES = ["Low", "Medium", "High"]

// One row for each phase before the last, "P4 Simulation".
export const hoursTable: TableField = {
  key: "hours",
  label: "Hours and lessons learned",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: DELIVERABLE_PHASES.map(({ phase }) => ({ phase })),
  rowName: { column: "phase", fallback: "Phase" },
  columns: [
    { key: "phase", label: "Phase", type: "text" },
    {
      key: "planned",
      label: "Planned in P2.2",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "lesson",
      label: "Key lesson learned",
      type: "longText",
      required: true,
    },
    { key: "note", label: "Note for next time", type: "text", required: true },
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
    {
      key: "difficulty",
      label: "Difficulty",
      type: "select",
      options: DIFFICULTIES,
      required: true,
    },
  ],
}
