import type { ToolInput } from "@imhogen/engine/tools/define-tool"

import { roleTitle, teamRoles } from "@/lib/role-names"

// What the workbooks that improve a process (03A and 03B) are both made of: columns,
// tables, and the words of a failed check. It is here and in neither of them, since a
// workbook never imports another one.

type TableInput = Extract<ToolInput["fields"][number], { type: "table" }>

export type ColumnInput = TableInput["columns"][number]

export const YES = "Yes"

// How a screen's check came out, in the baseline.
export const PASSED = "Passed"

export const FAILED = "Failed"

// The students. No student may record a supervisor's check, so SUP is not offered.
const students = ["PL", ...teamRoles] as const

export const text = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "text",
  required: true,
})

export const longText = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "longText",
  required: true,
})

export const pick = (
  key: string,
  label: string,
  options: string[],
  startsAs?: string
): ColumnInput => ({
  key,
  label,
  type: "select",
  options,
  required: true,
  ...(startsAs && { startsAs }),
})

// An ID the server gives a row, which never changes or comes back.
export const keptId = (
  label: string,
  prefix: string,
  keptIn: string
): ColumnInput => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

// One or more students, each named in full in the list.
export const pickStudents = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "select",
  multiple: true,
  options: [...students],
  optionNames: Object.fromEntries(
    students.map((role) => [role, roleTitle(role)])
  ),
  required: true,
})

// A table people add rows to, whose rows keep their IDs.
export const growingTable = (
  key: string,
  label: string,
  least: number,
  columns: ColumnInput[]
) => ({
  key,
  label,
  type: "table" as const,
  required: true,
  startsWithRow: least,
  leastRows: least,
  confirmRemove: true,
  columns,
})

// Where a table keeps the highest number it gave, so none is given twice.
export const lastGiven = (key: string) => ({
  key,
  label: "Last number given",
  type: "number" as const,
  systemFilled: true,
  hidden: true,
})

// A value under the tables that the app works out, such as "5" or "4 of 5"
// (lib/process-map.ts, process-steps.ts and process-review.ts).
export const count = (key: string, label: string, section = "Totals") => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  section,
})

const MOST_NAMED = 5

// "Not settled yet: BND-02, STK-03." It names five at most, then how many more.
export function naming(says: string, ids: readonly string[]): string[] {
  const more = ids.length - MOST_NAMED
  const named = ids.slice(0, MOST_NAMED).join(", ")

  return ids.length === 0
    ? []
    : [`${says}: ${named}${more > 0 ? ` and ${more} more` : ""}.`]
}

export const problemOf = (problems: readonly string[]) =>
  problems.length > 0 ? { problem: problems.join(" ") } : {}

export const tooFew = (count: number, least: number, says: string) =>
  count < least ? [says] : []
