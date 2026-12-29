import type { TableField } from "@imhogen/engine/tools/define-tool"

import { total, totalInWords } from "./totals"

// What the closing screen of every last phase shares (02G-P7.3, 03H-P8.3, 04H-P8.3): the closing
// checklist, which the app works out, and the totals of the hours. Pure data, with no
// defineTool call, so the pure functions can import it. The sums are in
// lib/closing-hours.ts.

export const DONE = "Done"

export const OPEN = "Open"

export const AT_APPROVAL = "At final approval"

export const OPTIONAL = "Optional"

export const NOT_NEEDED = "Not needed"

export type ChecklistStatus =
  | typeof DONE
  | typeof OPEN
  | typeof AT_APPROVAL
  | typeof OPTIONAL
  | typeof NOT_NEEDED

export type ChecklistRow = {
  id: string
  control: string
  means: string
  owner: string
}

// `statuses` are those its rows can have, in the order the sheet of the route gives.
export const closingChecklist = (
  rows: readonly ChecklistRow[],
  statuses: readonly ChecklistStatus[]
): TableField => ({
  key: "checklist",
  label: "Closing checklist",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: rows.map((row) => ({ ...row })),
  columns: [
    { key: "id", label: "Check ID", type: "text" },
    { key: "control", label: "Control", type: "text" },
    { key: "means", label: "What it means", type: "text" },
    { key: "owner", label: "Owner", type: "text" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [...statuses],
      systemFilled: true,
      wraps: true,
      ...(statuses.includes(OPEN)
        ? { tones: { [DONE]: "good", [OPEN]: "bad" }, warnsOn: [OPEN] }
        : { tones: { [DONE]: "good" } }),
    },
  ],
})

// Filled in by sumsOfHours.
export const hoursSumFields = [
  total("estimatedHours", "Estimated hours"),
  total("actualHours", "Actual hours"),
  totalInWords("varianceHours", "Variance"),
  totalInWords("variancePercent", "Variance (%)"),
]

// Filled in by totalsOfHours, where the route says how close the estimate must be.
export const hoursTotalFields = [
  ...hoursSumFields,
  totalInWords("estimate", "Estimate"),
]
