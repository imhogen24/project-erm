import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { roleTitle, teamRoles } from "@/lib/role-names"

// The tables of P3.1 as data. The screen is made of them, and the totals and the
// checks count by the same ones (lib/design-basis.ts), so nothing here needs the
// server.

export const LOCKED = "Locked"

export const YES = "Yes"

export const CUSTOM = "Custom (AC-PD)"

const OEM = "OEM / COTS"

// The sheet's five units.
export const LEAST_UNITS = 5

// The rows that later calculations need, whatever the line makes.
export const basisRows = [
  { id: "PDB-01", parameter: "Raw Feed Rate", unit: "kg/hr" },
  { id: "PDB-02", parameter: "Raw Feed Moisture Content", unit: "% WB" },
  { id: "PDB-03", parameter: "Target Product Moisture", unit: "% WB" },
  { id: "PDB-04", parameter: "Ambient Air & Feed Temperature", unit: "°C" },
  { id: "PDB-05", parameter: "Daily Operating Schedule", unit: "hrs/day" },
  {
    id: "PDB-06",
    parameter: "Ambient Thermal Heat Loss Factor",
    unit: "% of heat in",
  },
] as const

export type BasisId = (typeof basisRows)[number]["id"]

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

export const unitOperationsTable: TableField = {
  key: "unitOperations",
  label: "Unit operations block sequence & inter-stage buffering",
  type: "table",
  required: true,
  startsWithRow: LEAST_UNITS,
  leastRows: LEAST_UNITS,
  confirmRemove: true,
  movableRows: true,
  columns: [
    keptId("Unit ID", "UOP-", "lastUnit"),
    text("name", "Unit Operation Name"),
    text("function", "Primary Function"),
    number("temperature", "Op. Temp (°C)"),
    number("pressure", "Op. Press (bar)"),
    text("buffer", "Buffer / Surge Sizing"),
    {
      key: "sourcing",
      label: "Custom / OEM",
      type: "select",
      options: [OEM, CUSTOM],
      optionNames: {
        [OEM]: `Bought ready-made (${OEM})`,
        [CUSTOM]: "Custom machine (AC-PD)",
      },
      required: true,
    },
    {
      key: "tagged",
      label: "PFD Tagged?",
      type: "select",
      options: [YES, "No"],
      startsAs: "No",
      required: true,
    },
  ],
}
