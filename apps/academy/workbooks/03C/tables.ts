import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { basisRows } from "@/lib/basis-parameters"
import { roleTitle, teamRoles } from "@/lib/role-names"

// The tables of P3.1 as data. The screen is made of them, and the totals and the
// checks count by the same ones (lib/design-basis.ts), so nothing here needs the
// server.

export const LOCKED = "Locked"

export const YES = "Yes"

// The students. No student may record a supervisor's check, so SUP is not offered.
const students = ["PL", ...teamRoles] as const

const text = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  required: true,
})

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

const keptId = (label: string, prefix: string, keptIn: string): Column => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

// What is typed of every parameter after its value and its unit.
const about: Column[] = [
  text("standard", "Basis / Standard"),
  { key: "note", label: "Design Margin / Note", type: "text" },
  {
    key: "verifiedBy",
    label: "Verified By",
    type: "select",
    options: [...students],
    optionNames: Object.fromEntries(
      students.map((role) => [role, roleTitle(role)])
    ),
    required: true,
  },
  {
    key: "lock",
    label: "Lock Status",
    type: "select",
    options: [LOCKED, "Pending"],
    startsAs: "Pending",
    required: true,
  },
]

export const designBasisTable: TableField = {
  key: "designBasis",
  label: "Process design basis & feedstock parameters",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: basisRows.map((row) => ({ ...row })),
  columns: [
    { key: "id", label: "Basis ID", type: "text" },
    { key: "parameter", label: "Design Parameter", type: "text" },
    number("value", "Nominal Value"),
    { key: "unit", label: "Unit", type: "text" },
    ...about,
  ],
}

export const otherParametersTable: TableField = {
  key: "otherParameters",
  label: "Other design parameters",
  type: "table",
  required: false,
  confirmRemove: true,
  columns: [
    keptId("Basis ID", "OPB-", "lastParameter"),
    text("parameter", "Design Parameter"),
    number("value", "Nominal Value"),
    text("unit", "Unit"),
    ...about,
  ],
}
