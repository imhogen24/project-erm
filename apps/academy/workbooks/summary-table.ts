import type { Column } from "@imhogen/engine/tools/define-tool"

import type { GateCheck, GateWork } from "@/lib/gate"

// A phase summed up in fixed lines on its last screen, which nobody types. Each line's
// status is the result of its checks on the phase page.

export const PASSED = "Passed"

export const FAILED = "Failed"

export const statusOf = (work: GateWork, ...checks: GateCheck[]) =>
  checks.every((check) => check.run(work).problem === undefined)
    ? PASSED
    : FAILED

export const summaryTable = (
  key: string,
  label: string,
  fixedRows: { section: string; source: string; owner: string }[]
) => ({
  key,
  label,
  type: "table" as const,
  readOnly: true as const,
  fixedRows,
  columns: summaryColumns,
})

const summaryColumns: Column[] = [
  { key: "section", label: "Section", type: "text" },
  { key: "outcome", label: "Outcome", type: "longText", systemFilled: true },
  { key: "target", label: "Target", type: "longText", systemFilled: true },
  { key: "source", label: "Source", type: "text" },
  { key: "owner", label: "Owner", type: "text" },
  {
    key: "status",
    label: "Status",
    type: "select",
    options: [PASSED, FAILED],
    systemFilled: true,
    tones: { [PASSED]: "good", [FAILED]: "bad" },
    warnsOn: [FAILED],
  },
]
